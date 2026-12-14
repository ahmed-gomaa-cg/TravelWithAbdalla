"use server";
import { makeBookingMutations } from "@/lib/admin/bookings/mutations";
const actions=makeBookingMutations();
export async function setBookingStatus(input:unknown){return actions.setStatus(input);}
export async function saveBookingNotes(input:unknown){return actions.saveNotes(input);}
export async function recordBookingPayment(input:unknown){return actions.recordPayment(input);}
export async function updateBookingPayment(input:unknown){return actions.updatePayment(input);}
export async function createManualBooking(input:unknown){return actions.createBooking(input);}
export async function uploadBookingReceipt(input:FormData){return actions.uploadReceipt(input);}
export async function attachBookingPaymentReceipt(input:FormData){return actions.attachReceipt(input);}
export async function getBookingReceipt(input:unknown){return actions.receiptUrl(input);}
