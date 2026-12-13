-- Приложение Б: 8 доставки с дати спрямо деня на изпълнение на миграцията
insert into public.deliveries (delivery_no, customer_name, customer_email, box, delivery_date, amount_eur, delivery_status) values
 ('FB-30411','Виктория Ангелова','viktoria.angelova@example.com','Classic – 3 рецепти × 2 порции', current_date-1, 36.90,'Доставена'),
 ('FB-30412','Стефан Маринов','s.marinov@example.com','Family – 4 рецепти × 4 порции', current_date-1, 79.90,'Доставена'),
 ('FB-30413','Радост Илиева','radost.ilieva@example.com','Classic – 3 рецепти × 2 порции', current_date-5, 36.90,'Доставена'),
 ('FB-30414','Камен Петков','kamen.petkov@example.com','Veggie – 3 рецепти × 2 порции', current_date-12, 34.90,'Доставена'),
 ('FB-30415','Jonas Weber','jonas.weber@example.de','Classic – 3 рецепти × 2 порции', current_date, 36.90,'В доставка'),
 ('FB-30416','Илияна Тодорова','iliyana.t@example.com','Fit – 4 рецепти × 2 порции', current_date-2, 44.90,'Доставена'),
 ('FB-30417','Борис Христов','b.hristov@example.com','Veggie – 3 рецепти × 2 порции', current_date-1, 34.90,'Доставена'),
 ('FB-30418','Надя Колева','nadya.koleva@example.com','Classic – 3 рецепти × 2 порции', current_date-6, 36.90,'Доставена');
