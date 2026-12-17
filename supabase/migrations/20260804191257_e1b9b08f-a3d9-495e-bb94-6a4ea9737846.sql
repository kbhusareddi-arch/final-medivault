CREATE POLICY "reports upload own folder" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'medical-reports' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "reports read own folder" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'medical-reports' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin()));

CREATE POLICY "reports delete own folder" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'medical-reports' AND (storage.foldername(name))[1] = auth.uid()::text);