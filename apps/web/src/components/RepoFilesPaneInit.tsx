import Script from "next/script";

export function RepoFilesPaneInit({
  storageKey = "repo-files-sidebar-open",
  defaultOpen = true,
  sidebarWidthPx = 288,
  gapPx = 16,
}: {
  storageKey?: string;
  defaultOpen?: boolean;
  sidebarWidthPx?: number;
  gapPx?: number;
}) {
  const openPx = sidebarWidthPx + gapPx;

  // Run as early as possible to avoid a first-paint layout jump where the fixed
  // sidebar renders but the content/header padding only updates after hydration.
  const js = `
(function(){
  try {
    var key = ${JSON.stringify(storageKey)};
    var v = window.localStorage ? window.localStorage.getItem(key) : null;
    var open = (v === null) ? ${defaultOpen ? "true" : "false"} : (v === "1");
    var px = open ? "${openPx}px" : "0px";
    document.documentElement.style.setProperty("--repo-files-pane-left-pad", px);
  } catch (e) {
    document.documentElement.style.setProperty(
      "--repo-files-pane-left-pad",
      ${defaultOpen ? `"${openPx}px"` : '"0px"'}
    );
  }
})();
`.trim();

  return <Script id="repo-files-pane-init" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: js }} />;
}
