import { onRequestGet as __i__code__ts_onRequestGet } from "/Users/tyfi/github-local/our-top-ten/web/functions/i/[code].ts"
import { onRequestGet as __u__handle__ts_onRequestGet } from "/Users/tyfi/github-local/our-top-ten/web/functions/u/[handle].ts"

export const routes = [
    {
      routePath: "/i/:code",
      mountPath: "/i",
      method: "GET",
      middlewares: [],
      modules: [__i__code__ts_onRequestGet],
    },
  {
      routePath: "/u/:handle",
      mountPath: "/u",
      method: "GET",
      middlewares: [],
      modules: [__u__handle__ts_onRequestGet],
    },
  ]