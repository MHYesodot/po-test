import path from "node:path";

const config = {
  plugins: {
    "@tailwindcss/postcss": {},
    [path.join(process.cwd(), "postcss.flatten-tailwind-layers.cjs")]: {},
  },
};

export default config;
