CREATE OR REPLACE FUNCTION public.prevent_client_user_authorization_changes()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF auth.uid() IS NOT NULL AND (
        NEW.role_id IS DISTINCT FROM OLD.role_id
        OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
        OR NEW.status IS DISTINCT FROM OLD.status
        OR NEW.official_role IS DISTINCT FROM OLD.official_role
        OR NEW.setup_completed IS DISTINCT FROM OLD.setup_completed
        OR NEW.is_demoted IS DISTINCT FROM OLD.is_demoted
    ) THEN
        RAISE EXCEPTION 'Authorization fields can only be changed by the trusted backend.'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_client_user_authorization_changes ON public.users;
CREATE TRIGGER prevent_client_user_authorization_changes
    BEFORE UPDATE OF role_id, tenant_id, status, official_role, setup_completed, is_demoted
    ON public.users
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_client_user_authorization_changes();
