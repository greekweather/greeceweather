-- Starts the severe outlook workflow on time, at 08:17 and 20:17 UTC.
-- First store a GitHub token (fine-grained, this repository, Actions: read and write):
--   select vault.create_secret('PASTE_TOKEN_HERE', 'github_actions_token');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
	'severe-outlook',
	'17 8,20 * * *',
	$$
	select net.http_post(
		url := 'https://api.github.com/repos/greekweather/greeceweather/actions/workflows/severe-outlook.yml/dispatches',
		headers := jsonb_build_object(
			'Authorization', 'Bearer ' || (
				select decrypted_secret from vault.decrypted_secrets where name = 'github_actions_token'
			),
			'Accept', 'application/vnd.github+json',
			'User-Agent', 'greeceweather'
		),
		body := '{"ref": "master", "inputs": {"scheduled": true}}'::jsonb
	);
	$$
);
