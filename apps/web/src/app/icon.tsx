import { ImageResponse } from "next/og";

export const size = {
  width: 512,
  height: 512,
};

export const contentType = "image/png";

export default function Icon() {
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
          borderRadius: 96,
        }}
      >
        <div
          style={{
            fontSize: 220,
            fontWeight: 800,
            letterSpacing: -8,
            color: "white",
            fontFamily: "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto",
            textShadow: "0 20px 60px rgba(0,0,0,0.45)",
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
