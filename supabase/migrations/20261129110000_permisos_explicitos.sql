-- Permisos explícitos para el rol `authenticated`, en vez de depender de los
-- privilegios por defecto del proyecto.
--
-- Hasta acá cada tabla heredaba select/insert/update/delete de los default
-- privileges que Supabase le ponía al esquema public. Las versiones nuevas ya
-- no los dan: una tabla creada por `postgres` nace solo con
-- truncate/references/trigger para la Data API, y PostgREST responde
-- "permission denied" aunque la política de RLS deje pasar. Se vio al levantar
-- el repo en una base local nueva: todas las tarjetas del panel quedaban en
-- "No se pudo cargar".
--
-- En "Hubby SP" las tablas existentes conservan los permisos que trajo el
-- volcado de la mudanza, así que esto ahí no cambia nada. Sirve para que el
-- repo levante igual en un proyecto nuevo, y deja escrito qué necesita la app.
--
-- La seguridad sigue siendo RLS: estos permisos dicen qué operaciones puede
-- intentar alguien con sesión, y las políticas de dueño deciden sobre qué
-- filas. `anon` no recibe nada: sin sesión la app no muestra datos.

grant select, insert, update, delete on table
  public.grocery_items,
  public.books,
  public.wishes,
  public.task_lists,
  public.tasks
to authenticated;

-- Las funciones nuevas tampoco se pueden ejecutar por defecto.
grant execute on function public.panel_resumen() to authenticated;
grant execute on function public.reorder_books(uuid[]) to authenticated;
grant execute on function public.marcar_reinicios(uuid[], date[]) to authenticated;
