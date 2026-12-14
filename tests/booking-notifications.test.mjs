import test from "node:test";
import assert from "node:assert/strict";
import { notifyAllBestEffort, returnAfterBestEffort } from "../lib/booking/notifications.ts";

test("an admin email failure cannot discard a created booking or block the customer email",async()=>{
 const delivered=[];const created={ok:true,ref:"TWA-ABC234",total:100,deposit:25};
 const notifications=await notifyAllBestEffort([async()=>{delivered.push("admin");throw new Error("Resend unavailable");},async()=>{delivered.push("customer");}]);
 const result=await returnAfterBestEffort(created,[async()=>{throw new Error("notification setup failed");}]);
 assert.deepEqual(notifications,[false,true]);assert.deepEqual(delivered,["admin","customer"]);assert.equal(result,created);
});

test("an admin inquiry email failure does not change the successful inquiry result",async()=>{
 const inquiry={ok:true,id:"inquiry-123"};const result=await returnAfterBestEffort(inquiry,[async()=>{throw new Error("Resend unavailable");}]);assert.equal(result,inquiry);
});
