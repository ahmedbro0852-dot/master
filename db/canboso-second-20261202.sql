-- Additional curated offers; preserve existing plans and overrides.
insert into public.master_store_plans(product_id,plan_index,product_name,plan_name,duration,price_piasters,available,max_quantity,admin_overridden) values
('canva-pro',2,'Canva Pro','Canva — مقعد فريق — 3 شهور','3 شهور',12500,true,1,false),
('canva-pro',3,'Canva Pro','Canva — مقعد فريق — 5 شهور','5 شهور',22500,true,1,false),
('canva-pro',4,'Canva Pro','Canva — مقعد فريق — 12 شهور','12 شهور',30000,true,1,false),
('duolingo',1,'Super Duolingo','Super Duolingo — 3 شهور — على حسابك','3 شهور',40000,true,1,false),
('duolingo',2,'Super Duolingo','Super Duolingo — 6 شهور — على حسابك','6 شهور',52500,true,1,false),
('quizlet-plus',1,'Quizlet Plus Unlimited','Quizlet Plus Unlimited — سنة — على حسابك','12 شهر',95000,true,1,false),
('microsoft-365',1,'Microsoft 365','Microsoft 365 + 1TB — سنتان — حساب جاهز','24 شهر',37500,true,1,false),
('microsoft-copilot',0,'Microsoft Copilot Pro','Microsoft Copilot Pro — 25–30 يومًا','25–30 يوم',37500,true,1,false)
on conflict(product_id,plan_index) do nothing;
