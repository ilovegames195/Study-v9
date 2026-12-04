#!/usr/bin/env bash
# Source-only reconstruction of combined workflow run #5.
# No disc files, credentials, generated game code, or game output are fetched.
set -euo pipefail
if [[ $# -ne 1 ]]; then
  echo "Usage: bash prepare-usa-source.sh NEW_WORK_DIRECTORY" >&2
  exit 2
fi
mkdir -p -- "$1"
RUNNER_TEMP="$(cd -- "$1" && pwd)"
export RUNNER_TEMP
if [[ -e "$RUNNER_TEMP/port" ]]; then
  echo "Refusing to overwrite existing port directory: $RUNNER_TEMP/port" >&2
  exit 2
fi
for tool in git python3 c++; do
  command -v "$tool" >/dev/null || { echo "Missing tool: $tool" >&2; exit 2; }
done

set -euo pipefail
cd "$RUNNER_TEMP"
git init port
cd port
git remote add browser https://github.com/dynamiteswag81/webcompiled.git
git remote add native https://github.com/patchzyy/Wiicompiled.git
git fetch --no-tags browser b19270fb9c1590673528a52d34ce4afb780cbee5
git branch browser-source FETCH_HEAD
git fetch --no-tags native 6b06f7303ae63a4d74c61e33a018f71ecd9dcf56
git branch native-source FETCH_HEAD
git checkout --detach browser-source
base=$(git merge-base browser-source native-source)
echo "Browser-only translator/build changes since common base:"
git diff --stat "$base" browser-source -- translator Launcher/WiiCompiled.Setup.Common
# Start from the complete newer translator to bring its ABI-related prerequisites
# together, then replay the browser-only translator changes.
git diff --binary "$base" browser-source -- translator Launcher/WiiCompiled.Setup.Common > "$RUNNER_TEMP/browser-translator.patch"
git restore --source=native-source --staged --worktree -- translator Launcher/WiiCompiled.Setup.Common
# Regional regression tests require the matching PAL, USA and Japan maps.
git restore --source=native-source --staged --worktree -- projects/mkwii projects/mkwii-ntsc-u projects/mkwii-ntsc-j
# Bring in the actual shared regional lookup table and mapping implementation.
git restore --source=native-source --staged --worktree -- runtime/include/guest_abi/guest_versions.inc runtime/include/guest_abi/guest_region.h runtime/game/guest_region.cpp runtime/src/guest_region.cpp
for region in mkwii mkwii-ntsc-u mkwii-ntsc-j; do
  test -s "projects/$region/MAP.txt"
done
for region in mkwii-ntsc-u mkwii-ntsc-j; do
  test -s "projects/$region/data_addresses.txt"
done
test -s runtime/include/guest_abi/guest_versions.inc
# The upstream test csproj links Linux launcher sources directly.
git restore --source=native-source --staged --worktree -- Launcher/WiiCompiled.Setup.Linux
test -f Launcher/WiiCompiled.Setup.Linux/InstallStages.cs
if test -s "$RUNNER_TEMP/browser-translator.patch"; then
  if ! git apply --3way --index "$RUNNER_TEMP/browser-translator.patch"; then
    # Resolve only the exact reviewed conflict; fail closed for any other change.
    expected=translator/src/Translator.Core/Build/TranslatedBuildShardEmitter.cs
    test "$(git diff --name-only --diff-filter=U)" = "$expected"
    python3 - "$expected" <<'PY'
import pathlib, sys, re
p=pathlib.Path(sys.argv[1])
s=p.read_text()
pattern=r'(?m)^<<<<<<< ours\n        if \(string\.IsNullOrWhiteSpace\(cppDirectory\) \|\| !TrackedFs\.DirectoryExists\(cppDirectory\)\) return Array\.Empty<string>\(\);\n        var functionPaths = modRecords\.Select\(static record => record\.SourcePath\)\.ToHashSet\(StringComparer\.OrdinalIgnoreCase\);\n        return TrackedFs\.EnumerateFiles\(cppDirectory, "\*\.\*", SearchOption\.AllDirectories\)\n=======\n        if \(string\.IsNullOrWhiteSpace\(cppDirectory\) \|\| !Directory\.Exists\(cppDirectory\)\) return Array\.Empty<string>\(\);\n        return Directory\.EnumerateFiles\(cppDirectory, "\*\.\*", SearchOption\.AllDirectories\)\n>>>>>>> theirs\n'
replacement='        if (string.IsNullOrWhiteSpace(cppDirectory) || !TrackedFs.DirectoryExists(cppDirectory)) return Array.Empty<string>();\n        return TrackedFs.EnumerateFiles(cppDirectory, "*.*", SearchOption.AllDirectories)\n'
s,n=re.subn(pattern,lambda _:replacement,s)
assert n==1, "Unexpected conflict content; manual review required"
assert '<<<<<<<' not in s and '>>>>>>>' not in s
assert 'DiscoverRetroExtraSources(string? cppDirectory, IReadOnlySet<string> functionPaths)' in s
p.write_text(s)
print("Resolved reviewed conflict: browser helper with upstream tracked filesystem")
PY
    git add "$expected"
    test -z "$(git diff --name-only --diff-filter=U)"
  fi
fi
test -f projects/mkwii-ntsc-u/recomp.yml
echo "Combined translator source prepared; game runtime not integrated."

set -euo pipefail
cd "$RUNNER_TEMP/port"
python3 - <<'PY'
from pathlib import Path
import re
addresses=set()
def replace(s,old,new):
    assert s.count(old)==1, f"Unexpected source for {old}"
    return s.replace(old,new)
def use_region(s):
    return replace(s,'#include "abi_bridge.h"','#include "abi_bridge.h"\n#include "guest_abi/guest_region.h"')
p=Path("runtime/src/system_bridge.cpp")
s=use_region(p.read_text())
for name,a in [("dolCtorStart","80244DE0"),("dolCtorEnd","80244EA0"),("ctorStart","8088f400"),("ctorEnd","8088f704")]:
    s=replace(s,f"const uint32_t {name} = 0x{a};",f"const uint32_t {name} = MKW_GADDR({a});")
    addresses.add(a.upper())
s=replace(s,"constexpr uint32_t kMem1ArenaLoDefault = 0x80399180u;","const uint32_t kMem1ArenaLoDefault = ::GuestRegion::CurrentFacts().mem1ArenaLo;")
assert s.count("0x524D4350u")==3
s=s.replace("0x524D4350u","::GuestRegion::CurrentFacts().gameCode")
s,n=re.subn(r"[ \t]+// RMCP[ \t]*$", "", s, flags=re.M)
assert n==3, "Unexpected regional game-code comment count"
p.write_text(s)
p=Path("runtime/src/hle/os/os_init.cpp")
s=use_region(p.read_text())
s=replace(s,'// VIGetTvFormat (0x801bacd8): CRITICAL, must return 1 (VI_PAL) not 0, or PAL builds\n// misbehave/panic.','// VIGetTvFormat must report the translated game region, including NTSC-U.')
s=replace(s,'RT_LOG_INFO(RT_TAG_OS) << "HLE_VIGetTvFormat_801bacd8 called: returning VI_PAL (1)" << std::endl;\n    return 1;','RT_LOG_INFO(RT_TAG_OS) << "HLE_VIGetTvFormat_801bacd8 called: returning " << ::GuestRegion::CurrentFacts().viTvFormat << std::endl;\n    return ::GuestRegion::CurrentFacts().viTvFormat;')
p.write_text(s)
p=Path("runtime/src/hle/gx/gx_init.cpp")
s=p.read_text()
s='#include "guest_abi/guest_region.h"\n'+s
# Only the twelve reviewed regional address constants in the matching upstream GX implementation.
names=["kFifoObjAddr","kGXDataAddr","kCpInterruptHandlerAddr","kGxCurrentThreadPtrAddr","kGxThreadQueueAddr","kCpuFifoObjAddr","kGpFifoObjAddr","kFifoWrapFlagAddr","kFifoWrapFlag2Addr","kPeTokenHandlerAddr","kPeFinishHandlerAddr","kPeThreadQueueAddr"]
for name in names:
    pattern=rf"constexpr uint32_t {name} = 0x([0-9A-Fa-f]{{8}})u?;"
    m=re.search(pattern,s)
    assert m, name
    a=m.group(1)
    s,n=re.subn(pattern,lambda _:f"const uint32_t {name} = MKW_GADDR({a});",s)
    assert n==1
    addresses.add(a.upper())
# Regionalize the matching FIFO storage operands, not unrelated hardware addresses.
for a in ["80344110","80344094","803440AC","80344090","80344098","803440A4","803440A8","80344710"]:
    s,n=re.subn(rf"\b0x{a}u?\b",f"MKW_GADDR({a})",s,flags=re.I)
    assert n>0, a
    addresses.add(a)
p.write_text(s)
p=Path("runtime/cmake/PublicProducts.cmake")
s=p.read_text()
s=replace(s,"function(mkw_configure_product target)\n","function(mkw_configure_product target)\n    if(NOT DEFINED MKW_TRANSLATED_GUEST_REGION)\n        message(FATAL_ERROR \"Regional shard manifest missing; re-run the regional translator.\")\n    endif()\n    target_sources(\u0024{target} PRIVATE \"\u0024{MKW_RUNTIME_SOURCE_DIR}/game/guest_region.cpp\")\n    target_compile_definitions(\u0024{target} PRIVATE MKW_TRANSLATED_GUEST_REGION=\u0024{MKW_TRANSLATED_GUEST_REGION})\n")
p.write_text(s)
# Build a small independent executable that exercises every newly mapped address.
lines=['#include "guest_abi/guest_region.h"','#include <cassert>','#include <cstring>','#include <cstdio>','int main(){','using namespace GuestRegion;','assert(Current()==Id::NtscU);','assert(std::strcmp(CurrentFacts().gameId,"RMCE01")==0);','assert(CurrentFacts().viTvFormat==0);','assert(CurrentFacts().mem1ArenaLo==0x80394E00u);']
for a in sorted(addresses):
    lines.append(f'assert(Map(0x{a}u, Id::NtscU).found); assert(MKW_GADDR({a})==Map(0x{a}u,Id::NtscU).address);')
lines+=['std::puts("All reviewed boot and GX regional address mappings passed");','}']
Path("../boot-gx-test.cpp").write_text("\n".join(lines)+"\n")
print(f"Adapted {len(addresses)} distinct address identities in browser boot/GX sources.")
PY
python3 - <<'PY'
from pathlib import Path
import subprocess, re
def upstream(path):
    return subprocess.check_output(["git","show","native-source:"+path],text=True)
header=upstream("runtime/include/guest_function_imports.h")
assert header.count('#include "guest_abi/cpu_context.h"')==1
header=header.replace('#include "guest_abi/cpu_context.h"','#include "ppc_runtime.h"')
Path("runtime/include/guest_function_imports.h").write_text(header)
source=upstream("runtime/src/abi_bridge.cpp")
start=source.index("namespace {\n\n[[noreturn]] void ReportMissingGuestFunction")
end=source.index("void TranslatedFunctionRegistry::BuildRawDispatchTableLocked()",start)
block=source[start:end]
assert "GuestFunctions::BaseTranslation" in block and "GuestFunctions::NextTranslation" in block
p=Path("runtime/src/abi_bridge.cpp")
s=p.read_text()
assert s.count('#include "abi_bridge.h"')==1
s=s.replace('#include "abi_bridge.h"','#include "abi_bridge.h"\n#include "guest_function_imports.h"')
p.write_text(s+"\n"+block.rstrip()+"\n")
p=Path("runtime/src/hle/os/os_init.cpp")
s=p.read_text()
s=s.replace('#include "guest_abi/guest_region.h"','#include "guest_abi/guest_region.h"\n#include "guest_function_imports.h"')
for address in ["801A961C","8055531C"]:
    decl=f'extern "C" void func_{address}(CpuContext* ctx);\n'
    call=f'func_{address}(ctx);'
    assert s.count(decl)==1 and s.count(call)==1
    s=s.replace(decl,"").replace(call,f"MKW_GUEST_FUNC({address})(ctx);")
p.write_text(s)
# Migrate the remaining six address identities, matching the pinned upstream call sites.
reviewed={
    "runtime/src/hle/audio/ax_effects.cpp":{"8012B830":2},
    "runtime/src/hle/net/network_config.cpp":{"801D8D30":1,"801D9E94":1},
    "runtime/src/hle/os/os_alarm.cpp":{"801AADE0":1,"801A0620":2},
    "runtime/src/hle/os/os_scheduler.cpp":{"801A1ED8":1},
}
for path, entries in reviewed.items():
    p=Path(path)
    s=p.read_text()
    ref=upstream(path)
    assert '#include "guest_function_imports.h"' not in s
    for address,count in entries.items():
        decl=f'extern "C" void func_{address}(CpuContext* ctx);\n'
        assert s.count(decl)==1, (path,address,"declaration")
        s=s.replace(decl,"")
        pattern=rf"\bfunc_{address}\((ctx|cpu)\)"
        s,n=re.subn(pattern,lambda m:f"MKW_GUEST_FUNC({address})({m[1]})",s)
        assert n==count and ref.count(f"MKW_GUEST_FUNC({address})")==count,(path,address,n)
    p.write_text('#include "guest_function_imports.h"\n'+s)
print("Migrated all eight previously inventoried direct calls across four files.")
# Hand-written registrations use PAL identities. Generated bulk records
# already carry region-specific addresses and must not be translated again.
p=Path("runtime/include/abi_bridge.h")
s=p.read_text()
assert s.count('#include "memory.h"')==1
s=s.replace('#include "memory.h"','#include "memory.h"\n#include "guest_abi/guest_region.h"')
for macro in ["_abi_trampoline_","_abi_native_trampoline_","_abi_native_trampoline_named_"]:
    old=f"MKW_DETAIL_MAKE_UNIQUE({macro}, __COUNTER__)(address,"
    assert s.count(old)==1,macro
    s=s.replace(old,f"MKW_DETAIL_MAKE_UNIQUE({macro}, __COUNTER__)(::GuestRegion::Translate(address),")
assert s.count("target == 0x8023BD38u")==1
s=s.replace("target == 0x8023BD38u","::GuestRegion::Is<0x8023BD38u>(target)")
assert s.count("info->address != kOSLoadContextAddress")==1
s=s.replace("info->address != kOSLoadContextAddress","info->address != MKW_GADDR(801A1F58)")
p.write_text(s)
print("Regionalized hand-written registrations and two dispatch special cases; bulk registration unchanged.")

# Make the regional definition available to translated object targets too.
p=Path("runtime/cmake/PublicProducts.cmake")
s=p.read_text()
old="function(mkw_configure_translated_target target)\n"
assert s.count(old)==1
s=s.replace(old,old+'    if(NOT DEFINED MKW_TRANSLATED_GUEST_REGION)\n        message(FATAL_ERROR "Missing translator region")\n    endif()\n    target_compile_definitions(\u0024{target} PRIVATE MKW_TRANSLATED_GUEST_REGION=\u0024{MKW_TRANSLATED_GUEST_REGION})\n')
p.write_text(s)
print("Migrated two reviewed direct boot calls and added the regional registry lookup implementation.")
PY
git diff --check
echo "Check for any remaining legacy direct calls:"
git grep -n -E 'func_[0-9A-Fa-f]{8}\(' -- runtime/src runtime/include > "$RUNNER_TEMP/legacy-calls.txt" || true
wc -l "$RUNNER_TEMP/legacy-calls.txt"
head -40 "$RUNNER_TEMP/legacy-calls.txt"
test ! -s "$RUNNER_TEMP/legacy-calls.txt"
c++ -std=c++20 -DMKW_TRANSLATED_GUEST_REGION=1 -Iruntime/include ../boot-gx-test.cpp runtime/game/guest_region.cpp runtime/src/guest_region.cpp -o ../boot-gx-test
../boot-gx-test
echo "Combined source experiment only; runtime ABI and full WASM compilation not verified."

set -euo pipefail
cd "$RUNNER_TEMP/port"
python3 - <<'PY'
from pathlib import Path
import re
manifest=Path("projects/mkwii-ntsc-u/recomp.yml").read_text()
assert re.search(r"(?m)^  game_id: RMCE01$",manifest)
assert re.search(r"(?m)^  region: E$",manifest)
hashes=re.findall(r"(?m)^    sha256: ([a-f0-9]{64})$",manifest)
assert len(hashes)==2
s=Path("web/build.sh").read_text()
def change(old,new):
    global s
    assert s.count(old)==1, old
    s=s.replace(old,new)
change("project=$workspace/projects/mkwii/recomp.yml","project=$workspace/projects/mkwii-ntsc-u/recomp.yml")
change("EXPECTED_DOL_SHA256=80d18895b39c63bd80f457398bfcbb91b7d16ac116a41a88967e954080155b05","EXPECTED_DOL_SHA256="+hashes[0])
change("EXPECTED_REL_SHA256=16d9d146112541fefea701ecb5bc1a496f9d50e4a752fbb5b6778e7c6399f67d","EXPECTED_REL_SHA256="+hashes[1])
assert s.count("--region P")==2
s=s.replace("--region P","--region E").replace("RMCP01","RMCE01").replace("PAL","NTSC-U")
change('[[ -n "$disc_image" ]] || { usage >&2; fail "a disc image path is required"; }','((skip_translate == 0)) || fail "Cached translation disabled in USA experiment"\n[[ -z "$retro_rewind_dir" ]] || fail "Retro Rewind disabled in USA experiment"\n[[ -n "$disc_image" ]] || { usage >&2; fail "a disc image path is required"; }')
change('out_dir="$workspace/web/dist"','out_dir="$workspace/web/dist-usa"')
change('build_dir="$workspace/web/build"','build_dir="$workspace/web/build-usa"')
change('Usage: web/build.sh DISC_IMAGE_OR_DIR [options]','Usage: web/build-usa-experimental.sh DISC_IMAGE_OR_DIR [options]')
s=s.replace("  --skip-translate      Reuse the existing generated/ translation (skips translate-recursive and\n                        emit-base-manifest; generate-data-init and emit-build-shards still run)","  --skip-translate      Disabled in this USA experiment")
p=Path("web/build-usa-experimental.sh")
p.write_text(s)
print("Combined USA build entry point prepared with clean-input validation.")
PY
bash -n web/build-usa-experimental.sh
bash web/build-usa-experimental.sh --help
if bash web/build-usa-experimental.sh --skip-translate; then
  echo "Unexpected cached translation acceptance"; exit 1
fi
if bash web/build-usa-experimental.sh --retro-rewind dummy; then
  echo "Unexpected mod acceptance"; exit 1
fi
echo "Build entry point syntax and argument checks passed. No game compilation attempted."

printf '\nSource preparation complete: %s/port\n' "$RUNNER_TEMP"
printf 'No game build produced. Do not publish proprietary game data or outputs.\n'
