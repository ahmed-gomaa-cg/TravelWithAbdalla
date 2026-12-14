import { z } from "zod";
export const egyptianMobile = z.string().regex(/^01[0125][0-9]{8}$/);
export const inquiryPreviewSchema = z.object({name:z.string().trim().min(2).max(120),phone:egyptianMobile,message:z.string().trim().min(5).max(3000),organization:z.string().trim().max(200).optional(),people:z.number().int().min(1).max(10000).optional()});
