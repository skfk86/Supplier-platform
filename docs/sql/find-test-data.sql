-- مَوْرِد — كشف البيانات التجريبية الظاهرة للمستخدمين (13 ديسمبر 2026)
-- قراءة فقط: هذا الاستعلام لا يحذف ولا يعدّل أي شيء.
-- يطلع: منتجات وموردين وإشعارات جماعية أسماؤها تشبه بيانات التجربة.
-- بعد ما تشوف النتيجة، قرّر إنت وعبد الحفيظ شنو يتمسح أو يتخفى. الحذف بملف منفصل لو طلبتوه.
select 'منتج' as type, p.id::text as id, p.name as title, p.price::text as detail, coalesce(b.business_name, pr.full_name) as owner
from public.products p
left join public.businesses b on b.id = p.business_id
left join public.profiles pr on pr.id = p.supplier_id
where p.is_active
  and (p.name ~* '(test|تجرب|تجريب|pank|iphone|ايفون|آيفون)'
       or b.business_name ~* '(test|تجرب|تجريب|phone call)'
       or pr.full_name ~* '(test|تجرب|تجريب|phone call)')
union all
select 'مورد', b.id::text, b.business_name, null, null
from public.businesses b
where b.business_name ~* '(test|تجرب|تجريب|phone call)'
union all
select 'إشعار جماعي', n.id::text, n.title, left(n.body, 80), null
from public.admin_notification_batches n
where n.title ~* '(test|تجرب|تجريب|عرض اليوم)' or n.body ~* '(test|تجرب|تجريب|شغال)'
order by 1, 3;
