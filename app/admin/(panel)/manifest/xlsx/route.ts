import { requireStaff } from "@/lib/admin/auth";
import { getAdminSource } from "@/lib/admin/source";
import { loadManifest } from "@/lib/admin/manifest/repository";
import { manifestDownload } from "@/lib/admin/manifest/export";
export async function GET(request:Request){await requireStaff();const departure=new URL(request.url).searchParams.get("departure");if(!departure)return new Response(null,{status:400});const model=await loadManifest(departure,await getAdminSource());if(!model.selected)return new Response(null,{status:404});return manifestDownload("xlsx",model.rows,model.metadata);}
