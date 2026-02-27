import requests
import json
import os
from dotenv import load_dotenv

load_dotenv()

api_key = os.getenv('ARGENSTATS_API_KEY')
headers = {'x-api-key': api_key}

for endpoint in ['/dollar', '/inflation', '/cer']:
    url = f'https://argenstats.com/api/v1{endpoint}?view=current'
    r = requests.get(url, headers=headers)
    print(f'\n=== {endpoint} ===')
    print(json.dumps(r.json(), indent=2))