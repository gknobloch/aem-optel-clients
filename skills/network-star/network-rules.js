/*
 * Network-star rules. Copy next to the project (not into code that ships) and edit.
 *
 * One site sits in the middle (the hub): a loyalty program, a member account, a marketplace.
 * Around it are the brand's other sites and apps (the spokes). The star shows the page views that
 * move between the hub and each spoke, each way, and between spokes.
 *
 * Only some of the sites have Optel. A site without it is still on the star: its flows are seen
 * from the other side (arrivals from it, clicks to it). A native app has no Optel inside it; it is
 * seen through its deep links (the link host a click goes to, the link host or Android package a
 * page view arrives from).
 */
export default {
  title: 'Example Rewards and its network',

  /*
   * The hub.
   *   id         short key: file name of its bundles (<id>-site.jsonl), env var of its domain key
   *              (OPTEL_DOMAIN_KEY_<ID>)
   *   host       the hostname Optel has data for
   *   doors      the hub's own hosts without Optel: sign-in, account, activation. A click from a
   *              spoke to a door counts as a flow to the hub (nobody sees the arrival)
   *   redirects  doors and old domains that redirect to the hub. The page that was clicked stays the
   *              referrer through a redirect, so the arrival is already counted on the hub: a click
   *              to these is never added. Check every door: curl -sI https://<door>/
   */
  hub: {
    id: 'rewards',
    label: 'Example Rewards',
    host: 'www.example-rewards.com',
    doors: ['auth.example-rewards.com', 'account.example-rewards.com', 'example-rewards.com', 'www.examplerewards.com'],
    redirects: ['example-rewards.com', 'www.examplerewards.com'],
  },

  /*
   * The spokes, drawn clockwise from the left. Put the largest first: it takes the left.
   *   id, label
   *   host     the hostname Optel has data for, if the spoke has Optel
   *   hosts    its other hosts: second domains, sign-in hosts, and for an app its deep-link hosts and
   *            Android package names (a page view opened from the app arrives from android-app://<package>)
   *   kind     'site' (default) or 'app' (drawn as a phone; it has no page views of its own)
   *   section  the hub's pages that live on this spoke (a path regex), such as /rewards on the shop.
   *            They are counted as part of the hub ("where the program is viewed"), and clicks
   *            between them and the rest of the spoke are drawn lighter: moving inside one site
   */
  spokes: [
    { id: 'shop', label: 'Example Shop', host: 'www.example-shop.com', section: '^/(rewards|loyalty)(/|$)' },
    { id: 'shopapp', label: 'Shop app', kind: 'app', hosts: ['example-shop.app.link', 'com.example.shop'] },
    { id: 'dept', label: 'Department store', hosts: ['www.example-dept.com', 'auth.example-dept.com'] },
    { id: 'group', label: 'Example Group', host: 'www.example-group.com' },
    { id: 'staff', label: 'Team member sites', hosts: ['team.example-group.com', 'benefits.example-group.com'] },
    { id: 'mobile', label: 'Example Mobile', hosts: ['mobile.example-rewards.com'] },
    { id: 'ins', label: 'Example Insurance', host: 'insurance.example-rewards.com', hosts: ['www.example-carinsurance.com'], section: '^/(rewards|member)(/|-|$)' },
    { id: 'rapp', label: 'Rewards app', kind: 'app', hosts: ['example-rewards.app.link', 'com.example.rewards'] },
  ],

  // fewer sampled page views than this and a flow is drawn dashed and marked: a direction, not a number to quote
  minSamples: 10,
};
