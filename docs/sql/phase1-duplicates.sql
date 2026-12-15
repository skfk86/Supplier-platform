-- =====================================================================
-- مَوْرِد — عرض أرقام التحويل المكررة القديمة (من قبل منع التكرار).
-- قراءة فقط، لا يغيّر شيئًا. كل سطر = محاولة دفع تحمل رقمًا مكررًا.
-- =====================================================================
with d as (
  select upper(regexp_replace(transfer_reference,'\s','','g')) as ref
  from public.order_payment_attempts_v2
  where status <> 'rejected' and transfer_reference is not null
  group by 1 having count(distinct payment_id) > 1
)
select a.transfer_reference, p.payment_code, a.status as attempt_status, p.status as payment_status,
       a.amount, a.created_at::date as day, pr.full_name as buyer
from public.order_payment_attempts_v2 a
join d on upper(regexp_replace(a.transfer_reference,'\s','','g')) = d.ref
join public.order_payments_v2 p on p.id = a.payment_id
left join public.profiles pr on pr.id = a.buyer_id
order by d.ref, a.created_at;
