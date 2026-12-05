// Tiny hash router: URLs look like  #/theories  or  #/?site=H&role=dog
// Hash URLs work on GitHub Pages with no server setup, and the part after
// "?" stores the Trend Builder's filters so every trend has a shareable link.
import { useEffect, useState } from "react";

export interface Route {
  path: string; // "/", "/theories", "/scanner"
  params: URLSearchParams;
}

function readHash(): Route {
  const hash = window.location.hash.replace(/^#/, "") || "/";
  const [path, query = ""] = hash.split("?");
  return { path: path || "/", params: new URLSearchParams(query) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(readHash);
  useEffect(() => {
    const onChange = () => setRoute(readHash());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

/** Update the URL's filters without adding a browser-history entry per click. */
export function replaceQuery(params: URLSearchParams, path = "/") {
  const query = params.toString();
  const url = `${window.location.pathname}${window.location.search}#${path}${query ? `?${query}` : ""}`;
  window.history.replaceState(null, "", url);
}
