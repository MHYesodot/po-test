import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "radial-gradient(circle at 30% 30%, #3b82f6 0%, #0b1220 55%, #020617 100%)",
          borderRadius: 40,
        }}
      >
        <div
          style={{
            fontSize: 76,
            fontWeight: 800,
            letterSpacing: -2,
            color: "white",
            fontFamily: "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto",
          }}
        >
          CZ
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}
