module.exports = function flattenTailwindLayers() {
  return {
    postcssPlugin: "flatten-tailwind-layers",
    AtRule: {
      layer(atRule) {
        // Tailwind v4 uses native CSS layers. Older Chromium builds (and some
        // embedded WebViews) may ignore @layer entirely, which makes the UI look
        // "unstyled".
        //
        // Unwrap @layer blocks so contained rules still apply.
        // Ordering is preserved because we replace in-place.
        if (!atRule.nodes || atRule.nodes.length === 0) {
          atRule.remove();
          return;
        }

        atRule.replaceWith(...atRule.nodes);
      },
    },
  };
};

module.exports.postcss = true;
