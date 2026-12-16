CREATE TABLE public.player_deductions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 allocation_id uuid NOT NULL REFERENCES public.earning_allocations(id),
 amount_paise bigint NOT NULL CHECK(amount_paise>0),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 500),
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid NOT NULL,
 UNIQUE(request_id,allocation_id)
);
ALTER TABLE public.player_deductions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.player_deductions FROM public,anon,authenticated;
GRANT SELECT ON public.player_deductions TO authenticated;
CREATE POLICY deductions_read ON public.player_deductions FOR SELECT TO authenticated USING (public.is_authorized_admin() OR public.is_authorized_viewer());
CREATE INDEX player_deductions_allocation_idx ON public.player_deductions(allocation_id);
CREATE FUNCTION public.deduct_player_pending(p_player_id uuid,p_amount_paise bigint,p_reason text,p_request_id uuid)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_balance bigint; v_remaining bigint; v_take bigint; a record; v_existing bigint;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_authorized_admin() THEN RAISE EXCEPTION 'Administrator required'; END IF;
 IF p_amount_paise IS NULL OR p_amount_paise<=0 OR p_request_id IS NULL OR p_reason IS NULL OR length(trim(p_reason)) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'Valid positive amount and reason required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 SELECT sum(d.amount_paise) INTO v_existing FROM public.player_deductions d WHERE d.request_id=p_request_id;
 IF v_existing IS NOT NULL THEN
 IF v_existing<>p_amount_paise OR EXISTS(SELECT 1 FROM public.player_deductions d JOIN public.earning_allocations x ON x.id=d.allocation_id WHERE d.request_id=p_request_id AND (x.player_id<>p_player_id OR d.reason<>trim(p_reason))) THEN RAISE EXCEPTION 'Request ID already used'; END IF;
 RETURN v_existing; END IF;
 PERFORM id FROM public.players WHERE id=p_player_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Player not found'; END IF;
 PERFORM ea.id FROM public.earning_allocations ea WHERE ea.player_id=p_player_id ORDER BY ea.id FOR UPDATE;
 SELECT coalesce(sum(a.pending_paise),0) -
 coalesce((SELECT sum(d.amount_paise) FROM public.player_deductions d JOIN public.earning_allocations x ON x.id=d.allocation_id JOIN public.earnings e ON e.id=x.earning_id WHERE x.player_id=p_player_id AND e.status='active'),0) -
 coalesce((SELECT sum(z.fee/z.n + CASE WHEN z.rn<=z.fee%z.n THEN 1 ELSE 0 END) FROM (SELECT ea.player_id,e.entry_fee_paise AS fee,count(*) OVER(PARTITION BY e.id) AS n,row_number() OVER(PARTITION BY e.id ORDER BY ea.player_id,ea.id) AS rn FROM public.earning_allocations ea JOIN public.earnings e ON e.id=ea.earning_id WHERE e.status='active' AND e.tournament_result='lost') z WHERE z.player_id=p_player_id),0)
 INTO v_balance FROM public.v_allocation_summary a WHERE a.player_id=p_player_id AND a.earning_status='active';
 IF p_amount_paise>v_balance THEN RAISE EXCEPTION 'Deduction exceeds unpaid balance'; END IF;
 v_remaining:=p_amount_paise;
 FOR a IN SELECT s.allocation_id,s.pending_paise-coalesce((SELECT sum(d.amount_paise) FROM public.player_deductions d WHERE d.allocation_id=s.allocation_id),0) AS available FROM public.v_allocation_summary s WHERE s.player_id=p_player_id AND s.earning_status='active' ORDER BY s.earned_at,s.allocation_id LOOP
 v_take:=least(v_remaining,greatest(a.available,0));
 IF v_take>0 THEN INSERT INTO public.player_deductions(allocation_id,amount_paise,reason,request_id,created_by) VALUES(a.allocation_id,v_take,trim(p_reason),p_request_id,auth.uid()); v_remaining:=v_remaining-v_take; END IF;
 EXIT WHEN v_remaining=0;
 END LOOP;
 IF v_remaining<>0 THEN RAISE EXCEPTION 'Insufficient unpaid allocations'; END IF;
 INSERT INTO public.audit_logs(admin_id,action,entity_type,entity_id,new_data) VALUES(auth.uid(),'player_pending_deducted','player',p_player_id,jsonb_build_object('amount_paise',p_amount_paise,'reason',trim(p_reason),'request_id',p_request_id));
 RETURN p_amount_paise;
END $$;
REVOKE ALL ON FUNCTION public.deduct_player_pending(uuid,bigint,text,uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.deduct_player_pending(uuid,bigint,text,uuid) TO authenticated;
