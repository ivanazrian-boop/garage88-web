// Separate lightweight scheduled Worker. The main Astro Worker owns all rendering/bindings.
export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil((async () => {
      const response = await env.GARAGE88_WEB.fetch("https://garage88.site/api/ucd/v1/covers/process", {
        method: "POST",
        headers: {"Authorization": "Bearer " + env.ADIGSI_COVER_TOKEN, "Content-Type": "application/json"},
        body: "{}",
      });
      const result = await response.text();
      if (!response.ok) throw new Error("Queue processor HTTP " + response.status + ": " + result.slice(0,500));
      console.log("Cover queue tick:", result.slice(0,500));
    })());
  }
};
