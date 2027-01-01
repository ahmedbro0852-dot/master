with scenarios(months,expected) as (values(array[1,2,3],1),(array[1,2],0),(array[1,3,4],0),(array[1,2,3,4],0),(array[1,2,3,4,5,6,7],1),(array[0,1,2,3],0),(array[1,1,1],0))
select months,expected,( with bounds as (select date_trunc('month',now() at time zone 'Africa/Cairo')::date as m),
 history as (select 1 as quantity,'completed' as status,'paid' as payment_status,0 as discount_piasters,m-i*interval '1 month' service_month,m-i*interval '1 month' order_month from bounds,unnest(scenarios.months) i), months as (
   select service_month,sum(quantity) units,row_number() over(order by service_month desc) seq
   from history,bounds where status='completed' and payment_status='paid' and service_month<m group by service_month
 ), streak as (
   select * from months,bounds where service_month=m-seq*interval '1 month'
 )
 select case when count(*)%4=3 and not exists(
   select 1 from history,bounds where (service_month=m or order_month=m)
     and (status='completed' or discount_piasters>0)
 ) then (min(units) filter(where seq<=3))::int else 0 end from streak
) as actual from scenarios;
