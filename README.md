# hopmap

`hopmap` is an advanced, real-time telemetry dashboard and network visualization suite engineered for local Tor instances. Built using a Python (Flask) backend and an interactive frontend, it intercepts active Tor circuits via local control ports, cross-references node identities against upstream Tor directory authorities using the Onionoo API, and projects geographic data using geodesic path vectors, dynamic particle stream animations, and path security analytics.

---

## Key Features

* **Geodesic Path Mapping**: Computes quadratic Bézier curves to plot geographic routing paths across map coordinates, rendering real-time particle streams that visualize directionality and traffic velocity.
* **Granular Node Telemetry**: Evaluates entry guards, middle relays, and exit nodes to expose critical parameters:
* Normalized data rate and bandwidth capacity processing.
* Autonomous System Number ($ASN$) and routing organization metadata.
* Consensus status flags (`Guard`, `Exit`, `Stable`, `Fast`) mapped to contextual UI tokens.


* **Deterministic Path Resilience Scoring**: Dynamically calculates an Autonomous System ($AS$) Diversity Score to identify path-correlation vectors and single-point network footprint exposure risks.
* **Circuit Lifecycle Control**:
* **Asynchronous `NEWNYM` Signaling**: Dispatches low-level instructions to the Tor controller to reset execution paths and clear active pipelines.
* **On-Demand Polling Handshaking**: Allows manual cache invalidation and network discovery re-triggering directly from the header interface.


* **High-Performance Architecture**:
* **Synchronous Bulk Lookups**: Amortizes upstream API cost by grouping multiple cryptographic fingerprints into a unified, single-roundtrip Onionoo network payload.
* **Thread-Safe TTL Caching**: Implements an in-memory transactional cache layer backed by a Mutex (`threading.Lock`) and a 300-second Time-To-Live (TTL) to mitigate connection latency and isolate upstream API rate-limiting.


* **Dual-Engine Themes**: Leverages CSS Custom Properties linked to alternate spatial tilesets (CartoDB Dark Matter / Voyager) for adaptive day/night tracking configurations.

---

## Deployment & Getting Started

### 1. Hardening the Tor Daemon Configuration

To allow `hopmap` to read network state, your system's Tor daemon must have its control interface bound to localhost with proper authentication.

Modify your system's `/etc/tor/torrc` file to include the following configuration parameters:

```text
# Enable the loopback control socket
ControlPort 9051

# Generate an explicit hashed authentication pass
# Create this token by running: tor --hash-password your_secure_password
HashedControlPassword 16:CA7...YOUR_HASH_HERE...

# OPTIONAL: Prevent Tor from dropping into a dormant sleep state 
# when no external browser traffic is actively requesting data.
DisableNetwork 0
DormantClientTimeout 0

```

*Note: If your system configuration modifies these values, remember to restart the core service daemon:*

```bash
sudo systemctl restart tor

```

### 2. Software Installation

1. Clone or copy the project structure to your local repository space:
```bash
cd hopmap/

```


2. Establish and run an isolated Python virtual environment:
```bash
python3 -m venv venv
source venv/bin/activate

```


3. Install production dependencies:
```bash
pip install flask requests stem

```


4. Initialize the asynchronous development server:
```bash
python app.py

```


5. Monitor the endpoint matrix:
Open an active browser instance and direct it to `http://127.0.0.1:5000`.

---

## Comprehensive Troubleshooting & Diagnostics

If your dashboard interface displays network dropouts, empty routing rows, or authorization exceptions, evaluate these steps sequentially:

### Issue A: Dashboard reports "Tor Returned Absolutely Zero Circuits"

* **Symptom**: The backend initializes correctly, but the dashboard returns empty paths or hangs indefinitely while stating that Tor might still be bootstrapping.
* **Root Cause**: Modern Tor implementations utilize a resource-saving state known as **Dormant Mode**. If no local process has passed active SOCKS proxy requests through Tor since the daemon booted, Tor delays building circuits until forced.
* **Resolution**: Wake the daemon up by forcing a single, low-impact lookup payload through Tor's SOCKS interface in a separate shell terminal window:
```bash
curl --socks5-hostname 127.0.0.1:9050 https://check.torproject.org/api/ip

```


Upon receiving this transaction request, Tor will break containment out of its dormant sleep loop, instantly build a 3-hop circuit chain, and report `{"IsTor":true}`. Refresh your dashboard immediately after.

### Issue B: "Tor Controller Port Offline" or Socket Error 9051

* **Symptom**: UI panels render an error string reading `Tor Daemon Connection Failed`.
* **Verification Logic**: Run a diagnostic network utility check to confirm the port state:
```bash
sudo ss -tulpn | grep 9051

```


If the terminal outputs zero listening lines, verify that the `ControlPort 9051` directive is not commented out with a leading hash (`#`) in your `/etc/tor/torrc` file.

### Issue C: "Authentication Failed" Authentication Hash Mismatch

* **Symptom**: Logs complain about incorrect credentials or token validation errors during authentication handshakes.
* **Resolution**: Re-derive your secret passphrase string. Run:
```bash
tor --hash-password your_chosen_password

```


Copy the complete resulting token payload string block, overwrite your current `HashedControlPassword` key statement value inside `/etc/tor/torrc`, and restart the daemon. Ensure that the literal password string passed into `controller.authenticate(password="...")` in your `app.py` script matches this chosen passphrase.

---

## Directory Structure

```text
├── app.py                  # Flask Application Server & Stem Controller interface
├── static/
│   ├── css/
│   │   └── style.css       # Layout grids, responsive sizing, and Leaflet map canvas theme tokens
│   └── js/
│       └── dashboard.js    # Circuit state management, Bézier math engine, and DOM render cycles
└── templates/
    └── index.html          # Core application structure wrapper

```