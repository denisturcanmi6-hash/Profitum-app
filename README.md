# Profitum

Telegram Mini App for a Chișinău and Moldova task marketplace. Customers post jobs, masters take them. The bot menu button opens this page, which is published with GitHub Pages. Tasks and profiles are stored in Supabase.

This repository is the Mini App only. It does not contain the bot process that answers `/start` or other chat commands.

## Configure

Public client settings live in `index.html`:

- `SUPABASE_URL` and `SUPABASE_ANON_KEY` are the public Supabase client credentials. The anon key is safe to ship in the page only when row-level security is enabled. Do not put a service-role key or a Telegram bot token in this file.
- `ADMIN_TELEGRAM_IDS` is the list of numeric Telegram user ids that can see the admin controls. Hiding those controls is not access control. Apply `supabase/rls.sql` in the Supabase SQL editor. The anon key can still call update and delete until that is done, and this repo cannot apply it for you.

The VIP payment number shown in the app is still a placeholder (`+373 60 000 000`). Replace it with the real MIA number when you have one. Card payment is not connected: the pay button only explains that.

## Languages

Russian, Romanian, English, and Italian. Category chips, the new-task form, districts, the VIP dialog, and the contact dialog use the same strings. Stored category and district values stay stable (`Ремонт`, `Centru`, and so on) so existing rows still match.
