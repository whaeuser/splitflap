#!/bin/bash
# Start the Split-Flap Display Server

cd "$(dirname "$0")"
echo "Starting Split-Flap Display Server..."
python3 simple_server.py 8001