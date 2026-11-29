-- Calendario: los tipos de fecha pasan a ser categorías del usuario.
--
-- Hasta acá cada fecha tenía un `kind` fijo -confirmado, posible, libre,
-- feriado, nota- y cómo se pintaba estaba escrito en el código. Ahora son filas:
-- se crean, se renombran, se borran y cada una elige su color, su estilo y si
-- el día que toca se trabaja o no.
--
-- Las cinco de antes quedan como categorías iniciales, con el mismo aspecto, y
-- cada fecha cargada pasa a la suya. Todo en esta migración: si una sola fecha
-- quedara sin categoría, el `set not null` de abajo aborta y no cambia nada.

create table public.calendar_categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,

  name        text not null check (length(trim(name)) between 1 and 40),

  -- Una de las ocho de la paleta, que tienen su versión para el modo oscuro en
  -- globals.css, o cualquier otro elegido con el selector, en hexadecimal.
  color       text not null check (
    color in ('salvia', 'oceano', 'indigo', 'ciruela', 'rosa', 'ocre', 'pizarra', 'gris')
    or color ~ '^#[0-9a-f]{6}$'
  ),

  -- Cómo se dibuja: una barra sólida, punteada, solo el contorno, solo el
  -- texto, o ninguna barra y el número del día pintado, como un feriado.
  style       text not null default 'solido'
              check (style in ('solido', 'punteado', 'contorno', 'texto', 'numero')),

  -- El día que toca se pinta de gris, como un fin de semana.
  no_laborable        boolean not null default false,
  -- Los feriados nacionales no se guardan (los trae la app), pero toman el
  -- color de esta categoría. Una sola por usuario: ver el índice de abajo.
  feriados_nacionales boolean not null default false,

  position    integer not null default 0,

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  -- Lo pide la clave foránea compuesta de calendar_events: una fecha solo
  -- puede apuntar a una categoría de su mismo dueño. La foránea no pasa por
  -- RLS, y sin esto bastaría conocer el id de una categoría ajena.
  constraint calendar_categories_id_user_key unique (id, user_id)
);

create unique index calendar_categories_user_name_key
  on public.calendar_categories (user_id, lower(trim(name)));

-- Dos categorías reclamando los feriados nacionales no tendrían un ganador
-- claro. La app desmarca la anterior antes de marcar la nueva.
create unique index calendar_categories_feriados_key
  on public.calendar_categories (user_id)
  where feriados_nacionales;

-- La pantalla las pide todas, en orden.
create index calendar_categories_user_position_idx
  on public.calendar_categories (user_id, position);

create trigger calendar_categories_set_updated_at
  before update on public.calendar_categories
  for each row execute function public.set_updated_at();

-- Explícito, como toda tabla nueva: ver 20261129110000_permisos_explicitos.sql.
grant select, insert, update, delete on table public.calendar_categories to authenticated;

alter table public.calendar_categories enable row level security;

create policy "calendar_categories_owner"
  on public.calendar_categories for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- --- Las fechas pasan de tipo a categoría ----------------------------------

alter table public.calendar_events add column category_id uuid;

-- Las cinco de siempre, para cada usuario que ya existe. A un usuario nuevo se
-- las crea la app la primera vez que abre el calendario (CATEGORIAS_INICIALES
-- en app/(app)/calendario/categorias.ts, que repite esta lista).
insert into public.calendar_categories
  (user_id, name, color, style, no_laborable, feriados_nacionales, position)
select u.id, c.name, c.color, c.style, c.no_laborable, c.feriados_nacionales, c.position
from auth.users u
cross join (values
  ('Confirmado', 'salvia', 'solido',   false, false, 0),
  ('Posible',    'salvia', 'punteado', false, false, 1),
  ('Día libre',  'salvia', 'contorno', true,  false, 2),
  ('Feriado',    'salvia', 'numero',   true,  true,  3),
  ('Nota',       'gris',   'texto',    false, false, 4)
) as c (name, color, style, no_laborable, feriados_nacionales, position);

update public.calendar_events e
set category_id = c.id
from public.calendar_categories c
where c.user_id = e.user_id
  and c.name = case e.kind
    when 'confirmado' then 'Confirmado'
    when 'posible'    then 'Posible'
    when 'libre'      then 'Día libre'
    when 'feriado'    then 'Feriado'
    when 'nota'       then 'Nota'
  end;

-- Sin acción al borrar (el default), y no `cascade`: borrar una categoría con
-- fechas falla. La app primero pasa las fechas a otra o las borra, según lo
-- que se haya elegido, y recién después borra la categoría. Si en el medio
-- entra una fecha nueva, la base frena el borrado en vez de llevársela.
-- Tampoco `restrict`: al borrar el usuario, sus fechas y sus categorías se van
-- en cascada en la misma sentencia, y `restrict` chequearía antes de que se
-- fueran las fechas.
alter table public.calendar_events
  alter column category_id set not null,
  add constraint calendar_events_category_fkey
    foreign key (category_id, user_id)
    references public.calendar_categories (id, user_id),
  drop column kind;

-- Para el chequeo de la foránea al borrar una categoría y para mover sus
-- fechas a otra.
create index calendar_events_category_idx
  on public.calendar_events (category_id);
