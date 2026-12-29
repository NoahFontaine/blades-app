/** Leaves the app for a sign-in page of a calendar provider. */
export function goToSite(url) {
  const { protocol } = new URL(url);
  if (protocol !== "https:" && protocol !== "http:") throw new Error("The server sent a bad address.");
  window.location.assign(url);
}
