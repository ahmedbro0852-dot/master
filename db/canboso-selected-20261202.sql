-- Selected supplier offers: additions only; preserve every existing price and override.
insert into public.master_store_plans(product_id,plan_index,product_name,plan_name,duration,price_piasters,available,max_quantity,admin_overridden) values
('kling',2,'Kling AI','Kling AI — شهر — 750–1100 كريدت','1 شهر',75000,true,1,false),
('canva-pro',1,'Canva Pro','Canva Pro — دعوة فريق — شهر','1 شهر',5000,true,1,false),
('zoom',4,'Zoom Pro','Zoom Pro — 14 يوم — حساب جاهز','14 يوم',10000,true,1,false),
('zoom',5,'Zoom Pro','Zoom Pro — وصول تجريبي 28 يوم','28 يوم',20000,true,1,false),
('chatgpt-business',0,'ChatGPT Business — Workspace Seat','ChatGPT Business — مقعد — شهر','1 شهر',55000,true,1,false),
('telegram-premium',0,'Telegram Premium','Telegram Premium — 3 شهور','3 شهور',120000,true,1,false),
('telegram-premium',1,'Telegram Premium','Telegram Premium — 6 شهور','6 شهور',145000,true,1,false),
('telegram-premium',2,'Telegram Premium','Telegram Premium — 12 شهور','12 شهور',260000,true,1,false),
('amazon-prime-video',0,'Amazon Prime Video','Prime Video — 25–30 يومًا','25–30 يوم',15000,true,1,false),
('scribd-premium',0,'Scribd Premium','Scribd Premium — شهر','1 شهر',10000,true,1,false),
('brainfm',0,'Brain.fm','Brain.fm — 30 يوم','30 يوم',10000,true,1,false),
('photoroom-max',0,'PhotoRoom Max','PhotoRoom Max — 7 أيام','7 يوم',7500,true,1,false),
('kahoot-plus-gold',0,'Kahoot Plus Gold','Kahoot Plus Gold — تجربة 7 أيام','7 يوم',10000,true,1,false)
on conflict(product_id,plan_index) do nothing;
