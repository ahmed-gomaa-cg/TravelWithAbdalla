import { buildXlsx } from "../export/xlsx";
import { buildCsv } from "../export/csv";
import { manifestSheets, type ManifestMetadata, type ManifestRow } from "../export/manifest";
import copy from "../../../messages/admin/manifest.json";
export function manifestDownload(type:"xlsx"|"csv",rows:ManifestRow[],metadata:ManifestMetadata) {
 // Labels are localized before shaping either export, never raw operational codes.
 const safeRows=rows.map(row=>({...row,status:Object.values(copy.statuses).includes(row.status)?row.status:copy.statuses[row.status as keyof typeof copy.statuses]??copy.unknown}));
 const sheets=manifestSheets({rows:safeRows,metadata,labels:copy.labels});const sheet=sheets[0];
 const body=type==="xlsx"?buildXlsx({title:copy.title,creator:"Travel with Abdallah",sheets}):buildCsv({columns:sheet.columns,rows:[...sheet.rows,...(sheet.totals?[sheet.totals]:[])]});
 const filename=`${copy.filename} ${metadata.date}.${type}`;
 return new Response(body as BodyInit,{headers:{"Content-Type":type==="xlsx"?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="manifest.${type}"; filename*=UTF-8''${encodeURIComponent(filename)}`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
