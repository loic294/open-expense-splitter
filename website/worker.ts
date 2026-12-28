export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const publicHost = url.hostname === "openexpensesplitter.com" ||
      url.hostname === "www.openexpensesplitter.com";
    if (publicHost && (url.protocol !== "https:" || url.hostname !== "openexpensesplitter.com")) {
      url.protocol = "https:";
      url.hostname = "openexpensesplitter.com";
      url.port = "";
      return Response.redirect(url.href, 301);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
