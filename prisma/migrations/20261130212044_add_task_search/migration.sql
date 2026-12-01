-- Add full-text search vector and index
ALTER TABLE "tasks" ADD COLUMN "search_vector" tsvector;

CREATE OR REPLACE FUNCTION "tasks_search_vector_update"() RETURNS trigger AS $$
BEGIN
  NEW."search_vector" :=
    setweight(to_tsvector('simple', coalesce(NEW."title", '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(NEW."description", '')), 'B');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_tasks_search_vector"
  BEFORE INSERT OR UPDATE OF "title", "description"
  ON "tasks"
  FOR EACH ROW
  EXECUTE FUNCTION "tasks_search_vector_update"();

CREATE INDEX "tasks_search_vector_idx" ON "tasks" USING GIN ("search_vector");

UPDATE "tasks"
SET "search_vector" =
  setweight(to_tsvector('simple', coalesce("title", '')), 'A') ||
  setweight(to_tsvector('simple', coalesce("description", '')), 'B');
