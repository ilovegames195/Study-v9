export default {
  async fetch(request, env) {
    // Keep private R2 objects inaccessible until authentication is configured.
    return env.ASSETS.fetch(request);
  }
};
