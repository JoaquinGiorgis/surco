import Sim3DPage from "./Sim3DPage";

/** /3d?token=…&lot=… — por defecto el lote demo */
export default async function Page({ searchParams }: PageProps<"/3d">) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return <Sim3DPage token={one(sp.token) ?? "demo"} lot={one(sp.lot)} />;
}
