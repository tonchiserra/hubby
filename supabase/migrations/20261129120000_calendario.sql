-- Módulo: calendario.
-- Sigue la convención de módulo definida en el init: user_id con default
-- auth.uid(), RLS con política de dueño, índice por acceso y trigger de
-- updated_at.
--
-- No es una agenda del día a día: es la planilla de fechas del año -viajes,
-- vacaciones posibles, días libres, fechas para no olvidar-. Por eso cada fila
-- es un rango de días enteros y no un instante con hora.
--
-- Los feriados nacionales no se guardan: los trae la app al leer (ver
-- app/(app)/calendario/feriados.ts). Acá solo vive lo que carga el usuario,
-- incluidos los feriados propios que no son nacionales -el 24 y el 31 de
-- diciembre, uno provincial-.

create table public.calendar_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,

  title       text not null check (length(trim(title)) between 1 and 120),

  -- 'confirmado' y 'posible' son los dos estados de un plan, como en la
  -- planilla: un viaje que todavía no está cerrado se ve distinto del que sí.
  -- 'libre' es un día que no se trabaja sin ser feriado; 'feriado' es uno que
  -- no trae la lista nacional; 'nota' es una fecha para tener presente, sin
  -- plan detrás -el fin de una promo, un vencimiento-.
  kind        text not null default 'confirmado'
              check (kind in ('confirmado', 'posible', 'libre', 'feriado', 'nota')),

  -- Fechas de calendario, inclusivas en los dos extremos: un evento de un día
  -- tiene starts_on = ends_on. `date` y no `timestamptz` porque "el 7 de
  -- diciembre" no tiene hora ni zona.
  starts_on   date not null,
  ends_on     date not null,

  -- Un rango al revés no se puede dibujar, y uno de más de un año es casi
  -- seguro un error de tipeo en el año.
  constraint calendar_events_rango_valido check (
    ends_on >= starts_on and ends_on - starts_on <= 366
  ),

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Sin índice único por título, a diferencia de los otros módulos: "Buenos
-- Aires" puede repetirse dos veces en el mismo año y son dos viajes distintos.

-- Las dos lecturas filtran por el final del rango: la pantalla pide lo que
-- toca un año (ends_on >= 1 de enero y starts_on <= 31 de diciembre) y el
-- panel lo que todavía no terminó (ends_on >= hoy). Con ends_on adelante el
-- recorrido arranca en el primer evento que puede servir y se saltea el
-- historial entero.
create index calendar_events_user_ends_idx
  on public.calendar_events (user_id, ends_on);

create trigger calendar_events_set_updated_at
  before update on public.calendar_events
  for each row execute function public.set_updated_at();

-- Explícito: es la primera tabla que se crea en "Hubby SP", y los proyectos
-- nuevos de Supabase ya no le dan a `authenticated` select/insert/update/delete
-- por defecto (ver 20261129110000_permisos_explicitos.sql). Sin esto, RLS
-- dejaría pasar y PostgREST igual respondería "permission denied".
grant select, insert, update, delete on table public.calendar_events to authenticated;

alter table public.calendar_events enable row level security;

-- Con (select auth.uid()) desde el principio: se evalúa una vez por consulta y
-- no una por fila (ver 20260804120000_rendimiento_seguridad.sql).
create policy "calendar_events_owner"
  on public.calendar_events for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
