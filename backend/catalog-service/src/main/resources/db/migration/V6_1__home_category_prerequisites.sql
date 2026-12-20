-- V7 references imported category ids. Leave installations already past V7 untouched.
DO $$
BEGIN
    IF to_regclass('public.home_categories') IS NULL THEN
        INSERT INTO categories(id,name,slug,is_active) VALUES
          ('9a371f76-0dc2-c5fd-0b02-896eac2a97e5','Áo polo','bootstrap-polo-9a371f76',false),
          ('90eae78b-2f4a-ff0b-5d5a-1b4f44f2f7e5','Quần short','bootstrap-short-90eae78b',false)
        ON CONFLICT (id) DO NOTHING;
    END IF;
END $$;
