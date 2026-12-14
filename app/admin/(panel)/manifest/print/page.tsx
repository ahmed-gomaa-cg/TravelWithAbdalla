import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/admin/auth";
import { loadManifest } from "@/lib/admin/manifest/repository";
import { ManifestView } from "@/components/admin/manifest/ManifestView";
import { PrintButton } from "@/components/admin/manifest/PrintButton";
import copy from "@/messages/admin/manifest.json";
import "./print.css";
export default async function PrintManifest({searchParams}:{searchParams:Promise<{departure?:string}>}){await requireStaff();const {departure}=await searchParams;const model=await loadManifest(departure);if(!model.selected)notFound();return <div className="manifest-print-root"><div className="mb-5 flex flex-wrap gap-3 print:hidden"><PrintButton/><Link className="inline-flex min-h-11 items-center px-4 text-teal underline" href={`/admin/manifest?departure=${model.selected.id}`}>{copy.back}</Link></div><h1 className="mb-4 text-2xl font-semibold">{copy.title}</h1><ManifestView rows={model.rows} metadata={model.metadata} print/></div>;}
