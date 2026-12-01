insert into public.master_store_plans(product_id,plan_index,product_name,plan_name,duration,price_piasters,available,max_quantity,admin_overridden) values
('consensus',0,'Consensus','Pro — شهر','1 شهر',84000,true,5,true),
('consensus',1,'Consensus','المؤسسات — 3 شهور — 50 Deep Search شهريًا','3 شهور',134400,true,5,true),
('dreamina',0,'Dreamina','Advanced — شهر — 8600 كريدت','1 شهر',205200,true,5,true),
('dreamina',1,'Dreamina','US — 7 أيام — 8600 كريدت','7 أيام',216600,true,5,true),
('tod-mobile',0,'TOD Mobile','Mobile — شهر — للموبايل فقط','1 شهر',12000,true,5,true),
('capcut-ultra',0,'CapCut Ultra','Ultra — 53000 كريدت — حساب واحد','تُؤكد مدة الاشتراك قبل الدفع',185000,true,1,true),
('veo-extension',0,'Veo 3 Ultra — باقة إضافة المتصفح','45000 كريدت — 30 يوم','30 يوم',69900,true,5,true),
('veo-extension',1,'Veo 3 Ultra — باقة إضافة المتصفح','Unlimited وفق سياسة المزوّد — 30 يوم','30 يوم',95000,true,5,true),
('instagram-followers',0,'متابعون إنستجرام — دول عشوائية','بدون تعويض — 1000 متابع','مدة التنفيذ تُؤكد قبل الدفع',5000,true,5,true),
('instagram-followers',1,'متابعون إنستجرام — دول عشوائية','تعويض 30 يوم — 1000 متابع','مدة التنفيذ تُؤكد قبل الدفع',7000,true,5,true),
('instagram-followers',2,'متابعون إنستجرام — دول عشوائية','تعويض 60 يوم — 1000 متابع','مدة التنفيذ تُؤكد قبل الدفع',8500,true,5,true),
('instagram-followers',3,'متابعون إنستجرام — دول عشوائية','تعويض 90 يوم — 1000 متابع','مدة التنفيذ تُؤكد قبل الدفع',10000,true,5,true),
('instagram-followers',4,'متابعون إنستجرام — دول عشوائية','تعويض سنة — 1000 متابع','مدة التنفيذ تُؤكد قبل الدفع',13000,true,5,true)
on conflict(product_id,plan_index) do nothing;