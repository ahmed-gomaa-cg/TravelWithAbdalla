insert into public.message_templates (
  id,
  key,
  channel,
  label_ar,
  label_en,
  body_ar,
  body_en,
  placeholders,
  sort_order,
  is_active,
  is_demo
) values
(
  'b8000000-0000-4000-8000-000000000009',
  'whatsapp.booking_cancelled',
  'whatsapp',
  'إلغاء الحجز للعميل',
  'Booking cancellation to the customer',
  'أهلاً {customer_name}، تم إلغاء حجز {trip_name} يوم {date}. رقم الحجز: {ref}. لو محتاج مساعدة، كلمنا في أي وقت.',
  'Hello {customer_name}, your booking for {trip_name} on {date} has been cancelled. Booking number: {ref}. If you need any help, please get in touch.',
  array['customer_name', 'trip_name', 'date', 'ref'],
  90,
  true,
  true
),
(
  'b8000000-0000-4000-8000-000000000010',
  'email.booking_status_awaiting_payment',
  'email',
  'بيانات دفع الحجز للعميل',
  'Booking payment details for the customer',
  E'أهلاً {customer_name}، الأماكن متاحة لرحلة {trip_name} يوم {date}. لتأكيد حجزك {ref}، برجاء دفع العربون {deposit_amount} جنيه خلال {hold_hours} ساعة.\nبيانات الدفع:\n{payment_details}\nتابع حجزك: {tracking_url}',
  E'Hello {customer_name}, seats are available for {trip_name} on {date}. To confirm booking {ref}, please pay the EGP {deposit_amount} deposit within {hold_hours} hours.\nPayment details:\n{payment_details}\nTrack your booking: {tracking_url}',
  array['customer_name', 'ref', 'trip_name', 'date', 'deposit_amount', 'hold_hours', 'payment_details', 'tracking_url'],
  100,
  true,
  true
),
(
  'b8000000-0000-4000-8000-000000000011',
  'email.booking_status_confirmed',
  'email',
  'تأكيد الحجز للعميل',
  'Booking confirmation for the customer',
  E'أهلاً {customer_name}، تم تأكيد حجزك {ref} لرحلة {trip_name} يوم {date}. التحرك من {pickup} الساعة {pickup_time}.\nتابع حجزك: {tracking_url}',
  E'Hello {customer_name}, booking {ref} for {trip_name} on {date} is confirmed. Pickup is from {pickup} at {pickup_time}.\nTrack your booking: {tracking_url}',
  array['customer_name', 'ref', 'trip_name', 'date', 'pickup', 'pickup_time', 'tracking_url'],
  110,
  true,
  true
),
(
  'b8000000-0000-4000-8000-000000000012',
  'email.booking_status_cancelled',
  'email',
  'إلغاء الحجز للعميل',
  'Booking cancellation for the customer',
  E'أهلاً {customer_name}، تم إلغاء حجزك {ref} لرحلة {trip_name} يوم {date}. لو محتاج مساعدة، كلمنا في أي وقت.\nتابع حالة الحجز: {tracking_url}',
  E'Hello {customer_name}, booking {ref} for {trip_name} on {date} has been cancelled. If you need any help, please get in touch.\nView the booking status: {tracking_url}',
  array['customer_name', 'ref', 'trip_name', 'date', 'tracking_url'],
  120,
  true,
  true
)
on conflict (key) do nothing;
