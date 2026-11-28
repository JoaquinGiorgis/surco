"use client";
import dynamic from "next/dynamic";

const Sim3D = dynamic(() => import("@/components/Sim3D"), { ssr: false });

export default function Page() {
  return <Sim3D token="demo" />;
}
