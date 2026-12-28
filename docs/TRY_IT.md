# Try it: a 20-minute tour

A step-by-step test of the whole app, with what you should see. Use it
to check a new version, and to write feedback. Words and rules:
`docs/USER_GUIDE.md`.

## Before you start

- On Tailscale, [open the test server](http://home-server:8000) and check
  the redirect to HTTPS on port 10443 before signing in (see
  [deployment](../DEPLOY.md)). Or use `http://localhost:5173` (see `DEVELOPMENT.md`;
  a real run needs JetStream, Control, a registered worker and a reachable model).
- You are an admin, and at least one model is **available**
  (Admin → Models). Example for Ollama: `qwen2.5:3b`.
- For the roles part: a second account. Open a private browser window
  for it.

Write down anything that is wrong, unclear or slow, with the step number
(a template is at the end).

## 1. Account

1. Open the app. Explore **Publications** and **Public labs** without logging in.
2. Return to **Home** and click **Create an account**. Sign up.
   You see your home page with **New workspace**.
3. Reload the page. → You are still logged in.

## 2. Workspace

4. **New workspace**: name "Sky research", a description. → The
   workspace page opens. Facts: *Private · Owner*. Tabs: Tasks, Works,
   Files, Members, Activity, Settings.
5. **Settings → Edit**: change the description. → The new text shows at once.

## 3. People and roles

6. In the private window, sign up as a second person (for example
   `bob`).
7. Back as the owner: **Members** → add `bob`. → Bob appears with the
   checkboxes *Editor* and *Reviewer*, and his id.
8. Tick **Reviewer** for Bob.
9. As Bob, open the workspace (Workspaces → Mine). → Bob sees the tabs
   but no *New task*, no *Upload*, no *Activity*.

## 4. Files

10. As the owner: **Files → Upload files**, choose one or two small
    files. → They are listed with size and date. **Download** works.

## 5. A task

11. **Tasks → New task**: title "Why is the sky blue?", task "Explain
    why the sky is blue in the day and red at sunset." Select `research`,
    an available provider and model, and Bob as reviewer. Click **Save draft**.
    → The task page opens: status *Draft*, 7 waiting steps (plan, search,
    fetch, summarize, verify, synthesize, write).
12. **Queue**. → *Queued*, then *Running* (when the worker takes it).
    Watch the steps turn to done one by one, with summaries and times.
    No reload needed.
13. Under *plan*, open the **model call**. → You see the system prompt,
    the prompt with your task, the expected JSON shape, and the answer.
14. After about 2 minutes: *In review*. → **Result** shows the text,
    maybe some **(⚠ no source)** marks with a warning, and **Sources and
    quotes**. Open a source link: the quote should be on that page.

## 6. Review

15. As Bob: open the task. → The **Review** card. *Reject and run
    again* is off until you write a comment.
16. Write "Add a source for every sentence" and **Reject**. → The task
    goes back to *Queued*. New steps appear under *Revision after a
    rejected review*. Only the last steps run again.
17. When it is *In review* again, check the new revision. Select the
    first result in **Result history**. Decisions disappear. Return to
    **Latest**, read the new text and **Accept**. → *Done*.

## 7. Publish

18. As the owner: **Publish** → *New publisher…*, name "Sky Lab",
    keep the title, **Publish**. → The publication page opens.
19. Open the avatar and choose **Log out** (or use the private window logged out): **Publications**. → The
    publication is listed. The publication and publisher pages open
    without an account.

## 8. Public and archive

20. As the owner: **Make public**. As Bob or logged out, open the
    workspace. → Visitors see only its accepted works.
21. **Archive** the public workspace. → It is read-only and has no owner.
    As Bob: Workspaces → **Free to take** → open it → **Take**. → Bob is
    the owner now.

## 9. Admin

22. **Admin → Models**: untick *Available* for a model. → It is gone
    from *New task*. Tick it again.
23. **Admin → Activity**: you see the admin and publisher events.
24. On the publication page: **Remove from the feed**. → The feed no
    longer lists it.

## Feedback template

```
Step: 14
What I did: opened the second source link
What I expected: the quote is on the page
What happened: the page is a cookie banner, no quote visible
How bad: small / annoying / blocks me
Idea (optional): show the date the page was read next to the link
```

Also useful: screenshots, the task id (in the address: `/tasks/12`), and
the time it happened.
