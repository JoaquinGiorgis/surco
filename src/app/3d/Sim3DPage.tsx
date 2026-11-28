"use client";
import dynamic from "next/dynamic";

const Sim3D = dynamic(() => import("@/components/Sim3D"), { ssr: false });

export default function Sim3DPage({ token, lot }: { token: string; lot?: string }) {
  return <Sim3D token={token} lot={lot} />;
}
