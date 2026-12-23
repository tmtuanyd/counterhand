-- Supabase publishes the `public` schema through its Data API. This app never uses that API: its server holds
-- the only connection. Row level security without policies closes the tables, and these grants go as well.
DO $$
DECLARE api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', api_role);
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint
-- Tells open browsers that a shop changed. The message carries a number and no data: a browser that hears it
-- asks the server, which checks who is asking. The topic is the shop's random id.
-- On a Postgres without Supabase Realtime this does nothing, and browsers poll instead.
CREATE FUNCTION announce_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF to_regprocedure('realtime.send(jsonb, text, text, boolean)') IS NOT NULL THEN
    EXECUTE 'SELECT realtime.send($1, $2, $3, false)' USING jsonb_build_object('revision', NEW.revision), 'changed', 'shop:' || NEW.id;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER workspaces_announce AFTER UPDATE OF revision ON workspaces FOR EACH ROW EXECUTE FUNCTION announce_revision();
