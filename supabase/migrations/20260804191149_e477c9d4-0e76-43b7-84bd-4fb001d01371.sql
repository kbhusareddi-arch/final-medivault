-- Roles
CREATE TYPE public.app_role AS ENUM ('patient','doctor','hospital','laboratory','pharmacy','admin');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  phone text,
  organisation text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'admin')
$$;

CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid() OR public.is_admin());
CREATE POLICY "own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE POLICY "own roles read" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

-- Patients
CREATE TABLE public.patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  patient_uid text NOT NULL UNIQUE,
  full_name text NOT NULL,
  dob date,
  gender text,
  blood_group text,
  height_cm numeric,
  weight_kg numeric,
  allergies text[] NOT NULL DEFAULT '{}',
  chronic_conditions text[] NOT NULL DEFAULT '{}',
  current_medications text[] NOT NULL DEFAULT '{}',
  emergency_contact_name text,
  emergency_contact_phone text,
  address text,
  qr_token text,
  qr_expires_at timestamptz,
  emergency_mode boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.patients TO authenticated;
GRANT ALL ON public.patients TO service_role;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requester_name text NOT NULL DEFAULT '',
  purpose text NOT NULL DEFAULT 'Consultation',
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);
GRANT SELECT, INSERT, UPDATE ON public.consents TO authenticated;
GRANT ALL ON public.consents TO service_role;
ALTER TABLE public.consents ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_consent(_patient_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.consents c
    WHERE c.patient_id = _patient_id
      AND c.requester_id = auth.uid()
      AND c.status = 'approved'
      AND c.expires_at > now()
  )
$$;

CREATE OR REPLACE FUNCTION public.owns_patient(_patient_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.patients p WHERE p.id = _patient_id AND p.user_id = auth.uid())
$$;

CREATE POLICY "patient self read" ON public.patients FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin() OR public.has_consent(id));
CREATE POLICY "patient self insert" ON public.patients FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "patient self update" ON public.patients FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "patient self delete" ON public.patients FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE POLICY "consent read" ON public.consents FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR public.owns_patient(patient_id) OR public.is_admin());
CREATE POLICY "consent create" ON public.consents FOR INSERT TO authenticated WITH CHECK (requester_id = auth.uid());
CREATE POLICY "consent respond" ON public.consents FOR UPDATE TO authenticated
  USING (public.owns_patient(patient_id)) WITH CHECK (public.owns_patient(patient_id));

-- Reports
CREATE TABLE public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'other',
  file_path text,
  file_name text,
  report_date date NOT NULL DEFAULT current_date,
  ai_summary text,
  ai_findings jsonb,
  status text NOT NULL DEFAULT 'ready',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reports TO authenticated;
GRANT ALL ON public.reports TO service_role;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "report read" ON public.reports FOR SELECT TO authenticated
  USING (public.owns_patient(patient_id) OR public.has_consent(patient_id) OR public.is_admin());
CREATE POLICY "report insert" ON public.reports FOR INSERT TO authenticated
  WITH CHECK (public.owns_patient(patient_id) OR public.has_consent(patient_id));
CREATE POLICY "report update" ON public.reports FOR UPDATE TO authenticated
  USING (public.owns_patient(patient_id) OR public.has_consent(patient_id));
CREATE POLICY "report delete" ON public.reports FOR DELETE TO authenticated USING (public.owns_patient(patient_id));

-- Consultations
CREATE TABLE public.consultations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  doctor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  doctor_name text NOT NULL DEFAULT '',
  symptoms text,
  diagnosis text NOT NULL DEFAULT '',
  advice text,
  follow_up_date date,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.consultations TO authenticated;
GRANT ALL ON public.consultations TO service_role;
ALTER TABLE public.consultations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "consultation read" ON public.consultations FOR SELECT TO authenticated
  USING (public.owns_patient(patient_id) OR public.has_consent(patient_id) OR public.is_admin());
CREATE POLICY "consultation insert" ON public.consultations FOR INSERT TO authenticated
  WITH CHECK (doctor_id = auth.uid() AND public.has_consent(patient_id));

-- Prescriptions
CREATE TABLE public.prescriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  consultation_id uuid REFERENCES public.consultations(id) ON DELETE SET NULL,
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  doctor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  doctor_name text NOT NULL DEFAULT '',
  medicines jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text,
  status text NOT NULL DEFAULT 'issued',
  dispensed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  dispensed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.prescriptions TO authenticated;
GRANT ALL ON public.prescriptions TO service_role;
ALTER TABLE public.prescriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "prescription read" ON public.prescriptions FOR SELECT TO authenticated
  USING (public.owns_patient(patient_id) OR public.has_consent(patient_id) OR public.is_admin()
         OR public.has_role(auth.uid(),'pharmacy'));
CREATE POLICY "prescription insert" ON public.prescriptions FOR INSERT TO authenticated
  WITH CHECK (doctor_id = auth.uid() AND public.has_consent(patient_id));
CREATE POLICY "prescription dispense" ON public.prescriptions FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'pharmacy') OR public.is_admin())
  WITH CHECK (public.has_role(auth.uid(),'pharmacy') OR public.is_admin());

-- Lab requests
CREATE TABLE public.lab_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  doctor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  doctor_name text NOT NULL DEFAULT '',
  tests text[] NOT NULL DEFAULT '{}',
  notes text,
  status text NOT NULL DEFAULT 'pending',
  lab_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  report_id uuid REFERENCES public.reports(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
GRANT SELECT, INSERT, UPDATE ON public.lab_requests TO authenticated;
GRANT ALL ON public.lab_requests TO service_role;
ALTER TABLE public.lab_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "lab request read" ON public.lab_requests FOR SELECT TO authenticated
  USING (public.owns_patient(patient_id) OR public.has_consent(patient_id) OR public.is_admin()
         OR public.has_role(auth.uid(),'laboratory'));
CREATE POLICY "lab request insert" ON public.lab_requests FOR INSERT TO authenticated
  WITH CHECK (doctor_id = auth.uid() AND public.has_consent(patient_id));
CREATE POLICY "lab request update" ON public.lab_requests FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'laboratory') OR public.is_admin())
  WITH CHECK (public.has_role(auth.uid(),'laboratory') OR public.is_admin());

-- Appointments
CREATE TABLE public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  doctor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  doctor_name text NOT NULL DEFAULT '',
  department text,
  scheduled_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.appointments TO authenticated;
GRANT ALL ON public.appointments TO service_role;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "appointment read" ON public.appointments FOR SELECT TO authenticated
  USING (public.owns_patient(patient_id) OR doctor_id = auth.uid() OR public.has_consent(patient_id)
         OR public.is_admin() OR public.has_role(auth.uid(),'hospital'));
CREATE POLICY "appointment insert" ON public.appointments FOR INSERT TO authenticated
  WITH CHECK (public.owns_patient(patient_id) OR public.has_role(auth.uid(),'hospital') OR public.has_consent(patient_id));
CREATE POLICY "appointment update" ON public.appointments FOR UPDATE TO authenticated
  USING (public.owns_patient(patient_id) OR doctor_id = auth.uid() OR public.has_role(auth.uid(),'hospital'));

-- Notifications
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text,
  kind text NOT NULL DEFAULT 'info',
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "notification read" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "notification insert" ON public.notifications FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "notification update" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid());

-- Audit logs
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name text,
  action text NOT NULL,
  entity text,
  entity_id text,
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.audit_logs TO authenticated;
GRANT ALL ON public.audit_logs TO service_role;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "audit read admin" ON public.audit_logs FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "audit insert" ON public.audit_logs FOR INSERT TO authenticated WITH CHECK (true);

-- Profile bootstrap on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, phone)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name',''), NEW.raw_user_meta_data->>'phone')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, COALESCE((NEW.raw_user_meta_data->>'role')::public.app_role, 'patient'))
  ON CONFLICT (user_id, role) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE INDEX idx_reports_patient ON public.reports(patient_id);
CREATE INDEX idx_consents_patient ON public.consents(patient_id);
CREATE INDEX idx_prescriptions_patient ON public.prescriptions(patient_id);
CREATE INDEX idx_lab_requests_patient ON public.lab_requests(patient_id);