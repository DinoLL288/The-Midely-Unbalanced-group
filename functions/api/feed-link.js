// Returns the group's calendar subscribe link for the sync panel.
// The site has no passwords, so anyone who can open the site can copy
// this link — Luke asked for it to be shown rather than handed out.
export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.FEED_TOKEN) {
    return new Response(JSON.stringify({ error: 'Feed not set up yet' }), {
      status: 500, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
    });
  }
  const origin = new URL(request.url).origin;
  return new Response(JSON.stringify({ url: `${origin}/api/calendar-feed.ics?token=${env.FEED_TOKEN}` }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}
