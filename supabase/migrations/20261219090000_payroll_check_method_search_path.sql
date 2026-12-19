-- Security advisor: function_search_path_mutable on payroll_check_method_v1 (from 20261219030000_payroll_v1).
-- Pin its search_path like every other payroll function. No behaviour change.
alter function public.payroll_check_method_v1(text) set search_path = public;
