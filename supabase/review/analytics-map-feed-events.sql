-- Allow two new anonymous counters: map_page_view (world map page opened) and activity_feed_open
-- (visitor expanded 活動快訊). Rewrites only the event lists inside the three live functions, keeping
-- every other line exactly as production has it (same approach as editing the list by hand).
-- Before this runs, the site already sends the two events and the server just ignores them (returns false).
do $$
declare f regprocedure;def text;old text;
begin
 foreach f in array array['private.track_store_event(text,uuid,uuid,uuid,text)','private.track_store_event(text,uuid,uuid,uuid)','public.track_background_event(text,uuid,uuid,text)']::regprocedure[] loop
  def:=pg_get_functiondef(f);old:=def;
  if position('map_page_view' in def)>0 then continue;end if;
  def:=replace(def,'''source_visit'',''search_term_empty'')','''source_visit'',''search_term_empty'',''map_page_view'',''activity_feed_open'')');
  if def=old then raise exception 'event list not found in %',f;end if;
  execute def;
 end loop;
end $$;
