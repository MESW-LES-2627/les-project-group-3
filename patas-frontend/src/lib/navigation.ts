// The header's links (Task #175) and which one the current page belongs to.

export type NavLink = {
  href: string;
  label: string;
  // The line under a tile in the My Patas panel.
  hint?: string;
  // Paths that also belong to this link. The longest match wins, so a conversation
  // (/requests/<id>) lights Messages, and /requests lights Requests.
  also?: readonly string[];
};

export const PUBLIC_LINKS: readonly NavLink[] = [
  { href: "/animals", label: "Browse animals" },
  { href: "/matchmaker", label: "Matchmaker" },
];

export const MY_LINKS: readonly NavLink[] = [
  { href: "/animals/mine", label: "My animals", hint: "The animals you list" },
  { href: "/requests", label: "Requests", hint: "Sent and received" },
  {
    href: "/conversations",
    label: "Messages",
    hint: "Your conversations",
    also: ["/requests/"],
  },
  { href: "/profile", label: "Profile", hint: "Photo and about you" },
];

export const ALL_LINKS: readonly NavLink[] = [...PUBLIC_LINKS, ...MY_LINKS];

// A prefix ending in "/" covers what is inside it; any other covers itself and what
// is inside it, so "/requests" never matches "/requestsx".
function matches(pathname: string, prefix: string): boolean {
  return prefix.endsWith("/")
    ? pathname.startsWith(prefix)
    : pathname === prefix || pathname.startsWith(`${prefix}/`);
}

// The one link of `links` the page belongs to: the longest href or `also` prefix
// that matches. Given every link, "/animals/mine" lights My animals, not Browse.
export function currentLink(
  pathname: string,
  links: readonly NavLink[],
): NavLink | null {
  let best: NavLink | null = null;
  let bestLength = -1;
  for (const link of links) {
    for (const prefix of [link.href, ...(link.also ?? [])]) {
      if (matches(pathname, prefix) && prefix.length > bestLength) {
        best = link;
        bestLength = prefix.length;
      }
    }
  }
  return best;
}
