import os
import time
import threading
from flask import Flask, jsonify, render_template
from stem.control import Controller
import requests
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()

app = Flask(__name__)

# Fetch password from environment, default to empty string if missing
TOR_PASSWORD = os.getenv("TOR_CONTROL_PASSWORD", "")

# Thread-safe in-memory cache for Onionoo API data
onionoo_cache = {}
cache_lock = threading.Lock()
CACHE_TTL = 300  # 5 minutes

# ── Country Centroids Fallback ─────────────────────────────────
COUNTRY_COORDS = {
    "AD":(42.55,1.56),"AE":(24.0,54.0),"AF":(33.0,65.0),"AG":(17.07,-61.8),
    "AL":(41.0,20.0),"AM":(40.0,45.0),"AO":(-11.2,17.87),"AR":(-34.0,-64.0),
    "AT":(47.33,13.33),"AU":(-27.0,133.0),"AZ":(40.5,47.5),
    "BA":(44.0,17.0),"BB":(13.17,-59.53),"BD":(24.0,90.0),"BE":(50.83,4.0),
    "BF":(13.0,-2.0),"BG":(43.0,25.0),"BH":(26.0,50.55),"BI":(-3.5,30.0),
    "BJ":(9.5,2.25),"BN":(4.5,114.67),"BO":(-17.0,-65.0),"BR":(-10.0,-55.0),
    "BS":(24.25,-76.0),"BT":(27.5,90.5),"BW":(-22.0,24.0),"BY":(53.0,28.0),
    "BZ":(17.25,-88.75),"CA":(60.0,-95.0),"CD":(-2.5,23.5),"CF":(7.0,21.0),
    "CG":(-1.0,15.0),"CH":(47.0,8.0),"CI":(8.0,-5.5),"CL":(-30.0,-71.0),
    "CM":(6.0,12.0),"CN":(35.0,105.0),"CO":(4.0,-72.0),"CR":(10.0,-84.0),
    "CU":(21.5,-80.0),"CV":(16.0,-24.0),"CY":(35.0,33.0),"CZ":(49.75,15.5),
    "DE":(51.0,9.0),"DJ":(11.5,43.0),"DK":(56.0,10.0),"DM":(15.42,-61.33),
    "DO":(19.0,-70.67),"DZ":(28.0,3.0),"EC":(-2.0,-77.5),"EE":(59.0,26.0),
    "EG":(27.0,30.0),"ER":(15.0,39.0),"ES":(40.0,-4.0),"ET":(8.0,38.0),
    "FI":(64.0,26.0),"FJ":(-18.0,175.0),"FR":(46.0,2.0),"GA":(-1.0,11.75),
    "GB":(54.0,-2.0),"GD":(12.12,-61.67),"GE":(42.0,43.5),"GH":(8.0,-2.0),
    "GM":(13.47,-16.57),"GN":(11.0,-10.0),"GQ":(2.0,10.0),"GR":(39.0,22.0),
    "GT":(15.5,-90.25),"GW":(12.0,-15.0),"GY":(5.0,-59.0),"HN":(15.0,-86.5),
    "HR":(45.17,15.5),"HT":(19.0,-72.42),"HU":(47.0,20.0),"ID":(-5.0,120.0),
    "IE":(53.0,-8.0),"IL":(31.5,34.75),"IN":(20.0,77.0),"IQ":(33.0,44.0),
    "IR":(32.0,53.0),"IS":(65.0,-18.0),"IT":(42.83,12.83),"JM":(18.25,-77.5),
    "JO":(31.0,36.0),"JP":(36.0,138.0),"KE":(1.0,38.0),"KG":(41.0,75.0),
    "KH":(13.0,105.0),"KI":(1.42,173.0),"KM":(-12.17,44.25),"KN":(17.33,-62.75),
    "KP":(40.0,127.0),"KR":(37.0,127.5),"KW":(29.5,45.75),"KZ":(48.0,68.0),
    "LA":(18.0,105.0),"LB":(33.83,35.83),"LC":(13.88,-60.97),"LI":(47.17,9.53),
    "LK":(7.0,81.0),"LR":(6.5,-9.5),"LS":(-29.5,28.5),"LT":(56.0,24.0),
    "LU":(49.75,6.17),"LV":(57.0,25.0),"LY":(25.0,17.0),"MA":(32.0,-5.0),
    "MC":(43.73,7.4),"MD":(47.0,29.0),"ME":(42.5,19.3),"MG":(-20.0,47.0),
    "MK":(41.83,22.0),"ML":(17.0,-4.0),"MM":(22.0,98.0),"MN":(46.0,105.0),
    "MR":(20.0,-12.0),"MT":(35.83,14.58),"MU":(-20.28,57.55),"MV":(3.25,73.0),
    "MW":(-13.5,34.0),"MX":(23.0,-102.0),"MY":(2.5,112.5),"MZ":(-18.25,35.0),
    "NA":(-22.0,17.0),"NE":(16.0,8.0),"NG":(10.0,8.0),"NI":(13.0,-85.0),
    "NL":(52.5,5.75),"NO":(62.0,10.0),"NP":(28.0,84.0),"NR":(-0.53,166.92),
    "NZ":(-42.0,174.0),"OM":(21.0,57.0),"PA":(9.0,-80.0),"PE":(-10.0,-76.0),
    "PF":(-15.0,-140.0),"PG":(-6.0,147.0),"PH":(13.0,122.0),"PK":(30.0,70.0),
    "PL":(52.0,20.0),"PT":(39.5,-8.0),"PW":(7.5,134.5),"PY":(-23.0,-58.0),
    "QA":(25.5,51.25),"RO":(46.0,25.0),"RS":(44.0,21.0),"RU":(60.0,100.0),
    "RW":(-2.0,30.0),"SA":(25.0,45.0),"SB":(-8.0,159.0),"SC":(-4.67,55.47),
    "SD":(15.0,30.0),"SE":(62.0,15.0),"SG":(1.37,103.8),"SI":(46.12,14.82),
    "SK":(48.67,19.5),"SL":(8.5,-11.5),"SM":(43.77,12.42),"SN":(14.0,-14.0),
    "SO":(10.0,49.0),"SR":(4.0,-56.0),"SS":(8.0,30.0),"ST":(1.0,7.0),
    "SV":(13.83,-88.92),"SY":(35.0,38.0),"SZ":(-26.5,31.5),"TD":(15.0,19.0),
    "TG":(8.0,1.17),"TH":(15.0,100.0),"TJ":(39.0,71.0),"TL":(-8.83,125.92),
    "TM":(40.0,60.0),"TN":(34.0,9.0),"TO":(-20.0,-175.0),"TR":(39.0,35.0),
    "TT":(11.0,-61.0),"TV":(-8.0,178.0),"TW":(23.5,121.0),"TZ":(-6.0,35.0),
    "UA":(49.0,32.0),"UG":(1.0,32.0),"US":(38.0,-97.0),"UY":(-33.0,-56.0),
    "UZ":(41.0,64.0),"VA":(41.9,12.45),"VC":(13.25,-61.2),"VE":(8.0,-66.0),
    "VN":(16.0,106.0),"VU":(-16.0,167.0),"WS":(-13.58,-172.33),
    "YE":(15.0,48.0),"ZA":(-29.0,25.0),"ZM":(-15.0,30.0),"ZW":(-20.0,30.0),
}

def fetch_bulk_telemetry(fingerprints):
    """Fetches telemetry for multiple relays in a single Onionoo roundtrip."""
    now = time.time()
    needed = []
    result = {}

    with cache_lock:
        for fp in fingerprints:
            if fp in onionoo_cache and (now - onionoo_cache[fp]['timestamp'] < CACHE_TTL):
                result[fp] = onionoo_cache[fp]['data']
            else:
                needed.append(fp)

    if not needed:
        return result

    try:
        fp_param = ",".join(needed)
        url = f"https://onionoo.torproject.org/details?lookup={fp_param}"
        response = requests.get(url, timeout=10)
        
        if response.status_code == 200:
            data = response.json()
            relays = data.get('relays', [])
            
            with cache_lock:
                for r in relays:
                    fp = r.get('fingerprint', '').upper()
                    country_code = r.get('country', '??').upper()
                    
                    # Grab exact lat/long, or fallback to the centroid dictionary
                    lat = r.get('latitude')
                    lon = r.get('longitude')
                    
                    if lat is None or lon is None:
                        lat, lon = COUNTRY_COORDS.get(country_code, (None, None))

                    relay_info = {
                        'country': r.get('country_name', 'Unknown'),
                        'country_code': country_code,
                        'bandwidth': f"{round(r.get('observed_bandwidth', 0) / 1024 / 1024, 2)} MB/s",
                        'as_number': r.get('as', 'Unknown'),
                        'latitude': lat,
                        'longitude': lon,
                        'nickname': r.get('nickname', 'Unnamed')
                    }
                    onionoo_cache[fp] = {'timestamp': now, 'data': relay_info}
                    result[fp] = relay_info
                    
                for fp in needed:
                    if fp not in result:
                        fallback = {
                            'country': 'Unknown', 'country_code': '??', 'bandwidth': '0 MB/s',
                            'as_number': 'Unknown', 'latitude': None, 'longitude': None, 'nickname': 'Unknown'
                        }
                        onionoo_cache[fp] = {'timestamp': now, 'data': fallback}
                        result[fp] = fallback
    except Exception as e:
        print(f"Telemetry lookup failed: {e}")
        for fp in needed:
            if fp not in result:
                result[fp] = {
                    'country': 'Unknown', 'country_code': '??', 'bandwidth': '0 MB/s',
                    'as_number': 'Unknown', 'latitude': None, 'longitude': None, 'nickname': 'Offline API'
                }

    return result

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/circuits')
def get_circuits():
    try:
        with Controller.from_port(port=9051) as controller:
            controller.authenticate(password=TOR_PASSWORD)
            
            stem_circuits = controller.get_circuits()
            if not stem_circuits:
                return jsonify({"status": "ok", "circuits": [], "message": "Tor daemon is idle. Send traffic to build a circuit."})

            all_fps = []
            circuit_blueprints = []

            for circ in stem_circuits:
                if circ.status != 'BUILT':
                    continue
                
                hops_blueprints = []
                for i, (fp, nickname) in enumerate(circ.path):
                    role = 'guard' if i == 0 else 'exit' if i == len(circ.path) - 1 else 'middle'
                    all_fps.append(fp.upper())
                    hops_blueprints.append({"fingerprint": fp.upper(), "role": role, "nickname": nickname})
                
                circuit_blueprints.append({
                    "circuit_id": circ.id,
                    "hops_blueprints": hops_blueprints
                })

            telemetry_map = fetch_bulk_telemetry(all_fps)

            hydrated_circuits = []
            for cb in circuit_blueprints:
                hydrated_hops = []
                for hb in cb["hops_blueprints"]:
                    tel = telemetry_map.get(hb["fingerprint"], {})
                    hydrated_hops.append({
                        **hb,
                        **tel
                    })
                hydrated_circuits.append({
                    "circuit_id": cb["circuit_id"],
                    "hops": hydrated_hops
                })

            return jsonify({"status": "ok", "circuits": hydrated_circuits})

    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

@app.route('/api/newnym', methods=['POST'])
def trigger_new_identity():
    try:
        with Controller.from_port(port=9051) as controller:
            controller.authenticate(password=TOR_PASSWORD)
            controller.signal('NEWNYM')
            return jsonify({"status": "ok", "message": "NEWNYM signal sent successfully."})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000, debug=True)