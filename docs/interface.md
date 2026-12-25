# Browser workspace

The browser workspace is the operator interface for URUFLOW. Its pages share live observations, project scope and the current user's permissions.

## Navigation

| Page     | Work                                                                                   |
| -------- | -------------------------------------------------------------------------------------- |
| Overview | See every machine with its projects, find what is broken and what still needs a deploy |
| Projects | Manage project environments and follow releases across the fleet                       |
| Agents   | Enroll machines, inspect host resources and browse container inventory                 |
| Activity | Follow deployment, connectivity and alert events; inspect alert history                |
| System   | Inspect the server and its stored images, manage users and review the audit log         |
| Settings | Change the registry, webhooks and agent reporting                                      |

Use **Ctrl/⌘ K** to find projects, agents, containers and releases directly. Resource detail URLs remain stable. Existing links for Infrastructure, Releases, Containers, Alerts and Registry open their new locations.

Every page follows the same rules. A page about one project, release, agent or container opens with its name, its status and the few numbers that matter. A notice appears only when something needs you, and says why. Lists put what needs you first and show an icon, a status and usage bars for each row. Only the status is coloured, so a problem is said once.

Tab selection and table filters stay in the URL, including when you move between views. Your account menu is under the avatar in the top bar, beside resource search and help. It provides password changes, theme selection and **Sign out**, which ends your sessions on all devices. Connection status appears at the bottom of the sidebar.

## Overview

Overview combines a fleet summary, active issues and a map of your machines. Active alerts open on the same page. Container and release totals lead to their fleet views under Agents and Projects.

Each machine lists the projects it runs. Machines and projects with problems come first. A project tile has one block for each container, and the blocks shrink when a project has more than 18:

| Block          | Meaning                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------ |
| Green          | Running. The fill is memory use against the container limit, or the machine's memory without one |
| Red            | Exited, unhealthy or failed                                                                      |
| Amber          | Starting, restarting or missing                                                                  |
| Dashed outline | A job that finished                                                                              |
| Grey           | No current report from the machine                                                               |

A tile adds words only when something needs you, such as **worker exited** or **Changes not deployed**. A project on several machines appears on each of them. Projects without a known machine stay visible under **No machine**, and a build-only project appears on its builder. Builders and runners without projects share compact lists below, and a builder shows what it is building.

Select a tile to open the project below its row. The project is on the left with one sentence about its state, and its services branch out on the right with their live CPU and memory. Services that are not ready come first, with the reason: the exit code, the latest failed health probe or the Docker error. Hover over one to see which services depend on it. Select a service to open its container, or its logs if it is not ready.

More than eight services use two branches. The first 18 are shown, with the rest behind **Show more**; services that are not ready are always shown.

**Deploy changes** appears here when saved changes are waiting and your role allows it. Select the tile again or press Escape to close the project.

**Needs attention** shows projects that are degraded or not reporting. **Not deployed** shows projects whose saved configuration differs from their last successful release, and projects that were never deployed. The filter and the open project stay in the URL.

**Changes not deployed** compares configuration only. It ignores settings that do not reach containers: the release timeout, `watch` paths and deploy on push. It does not detect new Git commits, or a secret whose value changed under the same name. A rollback also shows it, because the saved configuration is no longer the one running.

## Projects

The project list puts projects that are not ready first, then those with saved changes to deploy. Each row shows one block per container, as on the Overview map, the CPU and memory of all its containers together with their share of the machines, and the last deploy, which also says when that deploy **failed**. **Status** names the most urgent thing, such as **worker exited** or **changes not deployed**, and reads **running** when all is well, or **finished** when it only had jobs to run. Selecting **CPU** or **Memory** puts the highest value first, and the search finds a project by the name of one of its services or machines. **Releases** holds the release history of every project.

A project opens with its status, how many services are ready, its total CPU and memory, and the last deploy with its branch and commit. A notice links to a release in progress, or to the last deploy if that failed. Services that are not ready are marked in the list below. The line under the title says where the project runs and which builder it uses. Each project has **Overview**, **Releases**, **Configuration**, **Settings** and **Activity**, according to permissions.

Overview lists the project's services. Each row says what the service is, such as **Built from lab/shop** or **Image cache:7**, with its state, CPU and memory, and one block per container. A block is red when the container stopped or fails, yellow while it starts or restarts, and dashed when its job is done. A service that needs others stands under the one that starts last, joined by a line; open it to see everything it needs. The line is red when the service above it is not ready. Services that are not ready come first, together with the ones joined under them. More than eight services without connections become smaller tiles under **Independent services**; the first 18 are shown, with the rest behind **Show more**.

A service on several machines has one block per machine. A service that is not ready shows the reason and a **Logs** button; open it to see every service that needs it. A saved service that was never deployed says **Not deployed** and does not count as a problem.

Select a service to open its details in place: the machine it runs on, why it stopped or fails, its health over the last 24 hours, what it needs and what needs it, ports, networks, volumes, limits, and its source branch and commit. Select a related service to open it instead; one that is not ready is red. **Logs** and **Open container** lead to the container on each machine. Select it again or press **Escape** to close. The selected service stays in the URL. When a health check first failed within an hour after the last deploy, the service says how long after; that is a hint, not proof that the deploy caused it.

**Deploy** starts a release of the saved configuration, and reads **Deploy changes** when saved changes are waiting. **Rollback** selects an eligible successful release. **Stop** stops managed project containers. A project you stopped reads **Stopped** and raises no alerts. Actions are disabled when their required state is absent or another release owns the project.

Before it starts, **Deploy** lists what changed in the saved configuration since the last successful release: services that are new or removed, and for each changed service its image, branch, ports, variables, limits and other settings. Services with the same changes share one entry. Variables, build arguments, labels, commands, health checks and logging options say that they changed without showing their values. The list compares configuration, so it cannot name new Git commits.

Active rollouts show amber progress states, including **Deploying** while runners replace containers. Container observations retain their actual state. Once the release ends, the project returns to its observed runtime health.

Configuration uses the full content width, with **YAML** and **Secrets & variables** tabs. Each editor keeps its revision, validation, save control and unsaved edits when switching tabs. Modified tabs show an indicator. The taller editor shows more of large files; **Expand editor** fills the screen while keeping save controls visible. **Escape** returns to the page. Saving one preserves unsaved edits in the other, and both contribute to the navigation guard. Editors remain read-only while their own save is in flight.

If a save conflicts with another revision, use **Copy unsaved edits** if needed, then **Load latest**. Confirming loads the new file and revision so you can apply changes again. During a conflict, **Discard edits** uses the same recovery path.

Saving does not deploy. [Projects](projects.md) owns file layout and variable syntax.

**Settings** turns deploy on push on or off for each repository and branch the project builds from, and says so when the server does not receive pushes at all. Administrators manage the webhook itself in **Settings → Webhooks**, and delete the project from **Delete project**, choosing whether its data volumes and registry images go too.

## Releases

A release has **Overview**, **Logs** and **Changes**. Active releases open on Logs. Selecting another tab keeps that selection while the release progresses.

A release opens with its status and its path: **Source**, **Build** and **Deploy**, each done, in progress, waiting, failed or skipped, with the commit, the builder and the machines. A rollback uses saved images, so it skips the build, and a build-only release has no deploy. When a release fails, a notice says where, such as **Build failed** or **Failed on 1 of 2 machines**, and gives the reason. Overview lists the outcome on every machine, and the exact commit and image of each service. **running now** marks the release whose containers are running. **Restore release** appears on earlier successful releases whose images are still stored, if your role allows it.

Changes compares the saved definition with the preceding release for the same project. A first release shows its initial definition. The saved definition remains available for inspection and copying; variable values are redacted.

## Agents and containers

Agents lists every machine, with those that are offline first, and **Containers** lists every container in the fleet.

An agent opens with its connection, its roles, its CPU, memory and disk, and how long the machine has been up. **Overview** shows the projects it runs as the same tiles as the first page, and the projects it builds images for. **Containers** lists what runs on it, **Metrics** charts CPU and memory since you opened the workspace, and **Details** holds its address, platform and version. Administrators remove an agent from Details after unassigning its projects.

Containers are listed by service, with the project underneath. Those that are not ready come first and say why, such as **exited, code 1** or **out of memory**. Selecting **CPU**, **Memory** or **Restarts** puts the highest value first. The search also matches the full Docker name, the machine and the status.

A container opens with its status, CPU, memory, uptime and restarts. When it is not ready, a notice gives the reason Docker or the last health check reported and names the services that need it, and the page opens on **Logs**. The other tabs are **Overview**, **Terminal**, **Metrics** and **Inspect**. Overview holds its health, image, release, ports, networks and storage. **Health** appears for services with a health check: one block per half hour of the last 24 hours, or per day of the last 30, red as far as checks failed and a thin line when there were none, with the share that passed, the answer times and the latest failures. The project and the machine are linked beside the title.

Operators with access to the project see **Terminal** and **Restart** on project containers. Terminal opens a shell inside the running container; leaving the tab ends it. Restart asks Docker to stop the container gracefully and start it again with the same configuration, and is unavailable while a release owns the project. The container shows **restarting** until Docker finishes, then its newly observed state. Both actions are recorded in the audit log.

Enrollment displays its setup command once. Save it, then confirm **I saved the enrollment command** before closing an unconnected agent's setup. The dialog also closes after the agent connects. The CA download remains available on Agents.

## Activity, System and Settings

Activity combines the live event feed with release records and durable alert history. Filter the timeline by event type or resource. **Alerts** puts active conditions first and keeps the resolved ones. Operators can resolve alerts within their project scope. [Operations](operations.md#alerts) lists what raises an alert, and when.

**System** shows the server itself and who can use it. The tabs you see depend on your role:

| Tab       | Shown to                 | Holds                                                                           |
| --------- | ------------------------ | ------------------------------------------------------------------------------- |
| Server    | Everyone                 | Server and registry health and version; host usage for people with fleet access |
| Images    | People with fleet access | Every image stored in the registry                                              |
| Users     | Administrators           | Accounts, roles and project grants                                              |
| Audit log | Administrators           | Every administrative action; shared Activity does not expose these records      |

Opening an image loads its digest and size, and a partial manifest reports **Size unknown**.

**Settings** holds what you can change while the server runs. Only administrators see it:

| Tab      | Holds                                                                             |
| -------- | --------------------------------------------------------------------------------- |
| Registry | Status, password rotation and how many images to keep for each service            |
| Webhooks | Receiving on or off, listener, certificate and secret, and the recent pushes      |
| Agents   | How often agents report, how quickly they reconnect, and what each agent uses now |

Every setting is one row with its control beside it. **Save** appears after you change a value, and **Cancel** restores the saved one. Turning a switch, rotating the registry password or replacing the webhook secret asks for confirmation first.

**Agents** groups the connected agents by the interval they really use, so an agent that does not follow the shared value stands out. Agents that are not connected come last. Until an administrator saves this page once, each agent keeps the values in its own file.

Each tab has its own address, such as `/system/users` or `/settings/registry`. Older `/system?tab=Access`, `/registry` and `/settings/deliveries` links open the matching tab.

The live event feed is a bounded server buffer. Release records, alert history and the administrative audit use persistent storage. [Security](security.md) explains roles, project grants and the local account recovery command.

## Live state and logs

The workspace shows connection state and marks old observations visibly. A reconnect preserves the last observation while the browser restores the stream. Empty fleets identify that no agents are enrolled.

Release logs are stored on the server. Container logs are collected from Docker through an agent. The viewer supports search, wrapping, follow controls, reconnect and download. Hidden browser tabs pause their log connection. Returning or reconnecting resumes from the last delivered cursor without appending the same tail again. Completed streams hide follow controls. `stderr` identifies an output stream; it does not classify every line as an error.

When a container leaves the inventory, its open page says **Removed** and retains the last observation and loaded logs. Use **Download loaded logs** to keep that browser buffer before leaving the view.

Log output is buffered in batches and retains the latest 2,000 loaded lines. Reconnection resumes each Docker stream from its saved cursor. Removed containers, invalid cursors and stream limits show an actionable error with manual retry. Relative times update independently of workspace snapshots, and hidden tabs pause time updates and registry polling.

The system, light and dark theme preference is saved in the browser and shared across tabs. Page transitions and loading indicators respect reduced-motion preferences. Arrow keys navigate tabs and the account menu; **Esc** closes dismissible surfaces. Narrow screens provide a navigation menu and scrollable page tabs.

Related: [Getting started](getting-started.md), [Configuration](configuration.md), [Troubleshooting](troubleshooting.md).
