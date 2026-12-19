# Phase 0 playbook: Setup

**Window:** Sat 19 Dec 15:30 → 18:00 IST · **Exit gate:** M0. Scaffold merged ✅, CI green ✅, AWS account ready, `GET /api/health` answers on the deployed `dev` stage.

Already done (PR #1): 0.5 monorepo scaffold, 0.6 CI, 0.7 CDK + `/health` Lambda code, 0.9 contracts v0.
Left: **0.1, 0.2, 0.3, 0.4, 0.7b, 0.8**. All of them need a human with accounts; none need code.

> Shell notes: commands are shown for **PowerShell** on Windows and work the same in bash/zsh on macOS/Linux unless marked. On Windows use `curl.exe`, not `curl` (that's an alias for `Invoke-WebRequest`).

---

## 0.1 Registration and student verification · all · 15 min
1. Each member registers **individually** at https://www.wemakedevs.org/aws/winter (a captain can't register others).
2. Each member creates or updates an **AWS Builder Center** profile and starts **student verification** (it can finish after submission, but start now).
3. Agree on the team in the WeMakeDevs dashboard (one team per person, max 4).
4. Post a screenshot of "registered + verification started" in the team chat.

**Done when:** every member has posted their screenshot.

## 0.2 Repo access · lead · 10 min
1. Collect GitHub usernames in chat.
2. Add each one (or use GitHub → Settings → Collaborators):
   ```powershell
   gh api -X PUT repos/Atul1242/Ouroboros/collaborators/<github-username> -f permission=push
   ```
3. Each teammate accepts the email invite, then runs:
   ```powershell
   git clone https://github.com/Atul1242/Ouroboros.git
   cd Ouroboros
   npm ci
   npm run check
   ```
   `npm run check` must end green (format, lint, typecheck, 33+ tests, cdk synth). Node 24 is required (`node -v`).
4. Fill in the team table in `docs/MEMORY.md` §2 (name, GitHub, role).
5. **Branch protection:** GitHub Free doesn't offer protection or rulesets on *private* repos. Until the repo goes public (Phase 5), the rule is social: PRs only, 1 review, CI green (`RULES.md` §2). After going public, enable it (Phase 5 playbook, step 5.3.8).

**Done when:** every teammate has `npm run check` green on their own machine.

## 0.3 AWS account · lead (+ B) · 40 min
One shared AWS account for the team, owned by the lead.

1. **Account, zero cost (decided 19 Dec, see MEMORY.md ADR-012):** create a **new** AWS account and pick the **Free plan** (not Paid) at sign-up.
   - On the Free plan AWS **can't charge you** unless you click *Upgrade to Paid plan*. Never click it.
   - You get USD 100 credit at sign-up, plus up to USD 100 more from the *Explore AWS → Earn AWS credits* activities on the console home (worth doing; ~10 min each).
   - A card usually isn't required; AWS may ask for one to verify identity. Even then, the Free plan doesn't bill.
   - The Free Tier is for **new** customers only: use an email that has never had an AWS account.
   - The Free plan ends after 6 months or when credits run out; the account is then suspended (data kept 90 days). Fine for a hackathon.
   - Region for everything: **Asia Pacific (Mumbai) `ap-south-1`**.
2. **Secure the root user:** enable MFA on root (IAM → Security credentials → Assign MFA). After this step, stop using root.
3. **Budgets** (Billing and Cost Management → Budgets → Create budget → *Use a template* → *Monthly cost budget*):
   - Budget 1: USD 5, email alerts at 80% and 100% to the lead + B.
   - Budget 2: USD 20, same recipients.
   - Also turn on *Free Tier usage alerts* (Billing preferences).
4. **Team access.** Pick one:
   - **Recommended: IAM Identity Center** (15 min): enable it in `ap-south-1` → create a group `ouroboros-devs` → permission set `AdministratorAccess` (session 8 h) → assign the group to the account → add each teammate as a user (they get an email, set a password + MFA). Everyone then uses `aws configure sso`.
   - **Fallback: IAM users:** IAM → User groups → `ouroboros-devs` with `AdministratorAccess` → one user per teammate, console access + **MFA required** → each creates **one** access key for the CLI.
   - Admin access is a conscious hackathon trade-off. The *app's* runtime roles are least-privilege (CDK grants). After the event, delete the users or the group.
5. **Don't request extra credits.** Our whole stack is estimated well under USD 5 for the event, inside the always-free allowances and the sign-up credit. (Also, Free plan accounts aren't eligible for promotional credits; the hackathon's form at https://www.wemakedevs.org/forms/winter-hacks-credits-request is only worth it if we ever had to switch to a Paid plan.)
6. Record the AWS account ID and owner in `docs/MEMORY.md` §11 (**PRIVATE** section, deleted before going public). Never in chat screenshots.

**Done when:** each teammate can sign in to the console with MFA and see `ap-south-1`.

## 0.4 AWS CLI + profile + CDK bootstrap · B (each deployer) · 20 min
1. Install AWS CLI v2:
   - Windows: `winget install -e --id Amazon.AWSCLI` (then open a **new** terminal)
   - macOS: `brew install awscli` · Linux: see the AWS CLI install guide
2. Configure a named profile called **`ouroboros-dev`**:
   - Identity Center: `aws configure sso` → SSO start URL from the Identity Center dashboard → region `ap-south-1` → profile name `ouroboros-dev`. Later logins: `aws sso login --profile ouroboros-dev`.
   - IAM user: `aws configure --profile ouroboros-dev` → paste the access key **into the terminal only** → region `ap-south-1` → output `json`.
3. Verify:
   ```powershell
   aws sts get-caller-identity --profile ouroboros-dev
   ```
4. **Bootstrap CDK once per account and region** (only one person needs to do this):
   ```powershell
   cd infra
   npx cdk bootstrap aws://<ACCOUNT_ID>/ap-south-1 --profile ouroboros-dev
   ```
5. Copy `.env.example` to `.env` (gitignored) and set `AWS_PROFILE=ouroboros-dev`.

**Done when:** `get-caller-identity` works for every deployer and the `CDKToolkit` stack exists in CloudFormation (ap-south-1).

## 0.7b First deploy · B · 20 min
1. From the repo root, on an up-to-date `main`:
   ```powershell
   cd infra
   npx cdk deploy --all -c stage=dev --profile ouroboros-dev
   ```
   Review the IAM changes it prints, then approve with `y`. Takes about 3–5 min the first time.
2. Copy the `Ouroboros-dev-Backend.ApiUrl` output (`https://<id>.execute-api.ap-south-1.amazonaws.com`).
3. Test it:
   ```powershell
   curl.exe -s https://<id>.execute-api.ap-south-1.amazonaws.com/api/health
   ```
   Expect `{"status":"ok","service":"ouroboros-api","stage":"dev",...}`.
4. In the console, confirm: Lambda `ouroboros-dev-api` (Node 24, arm64), DynamoDB table `ouroboros-dev-main` with GSI1 + TTL, the log group with 14-day retention.
5. Post the API URL in the team chat and in `docs/MEMORY.md` §11 (private section).
6. For the web app: create `apps/web/.env.local` with `VITE_API_PROXY_TARGET=<ApiUrl>`, run `npm run dev`, and check the footer shows "Service online".

**Done when:** steps 3 and 6 both work. **M0 reached.**

## 0.8 Live-data spike · D · time-box 45 min, then stop
Goal: decide whether we ship a live provider (task 2.12) or stay replay-only (ADR-005). Replay-only is a fine outcome.
1. Read https://railradar.in/docs: free-tier limits, **terms of use** (is non-commercial / hackathon use allowed?), auth method.
2. If the terms allow it: sign up, get a key, call the live-status endpoint for one real train running today.
3. Save a **scrubbed** sample response (no key, no personal data) to `packages/data/samples/railradar-live-status.json`.
4. Check: does it give (a) last reported station + time, (b) delay minutes, (c) platform at a station? Map each field to our `Observation` type in a short note.
5. If the key works, B stores it (never in git or chat):
   ```powershell
   aws ssm put-parameter --name /ouroboros/dev/railradar-api-key --type SecureString --value "<key>" --profile ouroboros-dev
   ```
6. Record the decision in `docs/MEMORY.md` §3 as **ADR-011 — Live provider: yes/no**, with the reason.

**Done when:** ADR-011 is written (either answer is fine). Never scrape NTES or any site whose terms forbid it.

---

## Phase 0 exit checklist (stand-up at 18:00)
- [ ] 0.1 all registered, verification started
- [ ] 0.2 all collaborators have `npm run check` green
- [ ] 0.3 AWS account with MFA + 2 budgets
- [ ] 0.4 profiles work, CDK bootstrapped
- [ ] 0.7b `/api/health` live on `dev`, web footer shows "Service online"
- [ ] 0.8 ADR-011 written
- [ ] Status board in `PHASES.md` updated
