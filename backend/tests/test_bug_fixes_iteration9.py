"""
Bug Fix Testing - Iteration 9
Tests for 5 user-reported issues:
1. Auto-connect doesn't work - ADB polling added
2. AA panel should only show when phone connected
3. Black screen when launched - fullscreen only when DHU running AND mode is fullscreen
5. Devices not saved - consequence of prompt not showing
"""

import pytest
import requests
import os
import time

from integration import BASE_URL, require_server

# Integration tests: skip, do not fail, when nothing is listening.
require_server()

class TestDHUStatusEndpoint:
    """Test GET /api/dhu/status returns correct phone_connected state"""
    
    def test_status_returns_phone_connected_false_no_adb(self):
        """In cloud env, no ADB devices so phone_connected should be false"""
        response = requests.get(f"{BASE_URL}/api/dhu/status")
        assert response.status_code == 200
        data = response.json()
        
        # Verify phone_connected field exists and is false (no ADB in cloud)
        assert "phone_connected" in data, "phone_connected field missing from status"
        assert data["phone_connected"] == False, "phone_connected should be false in cloud env"
        
        # Verify status field exists
        assert "status" in data, "status field missing"
        assert data["status"] in ["running", "stopped"], f"Invalid status: {data['status']}"
        print(f"✓ GET /api/dhu/status returns phone_connected: {data['phone_connected']}")
    

class TestDHUStartStopEndpoints:
    """Test DHU start/stop endpoints (will return error in cloud env)"""
    
    def test_dhu_start_endpoint_exists(self):
        """POST /api/dhu/start endpoint exists and responds"""
        response = requests.post(f"{BASE_URL}/api/dhu/start", json={
            "mode": "embedded",
            "borderless": True,
            "alwaysOnTop": True
        })
        assert response.status_code == 200
        data = response.json()
        
        # In cloud env, will return error (no OpenAuto installed) - that's expected
        assert "status" in data
        print(f"✓ POST /api/dhu/start responds: {data['status']}")
    
    def test_dhu_stop_endpoint_exists(self):
        """POST /api/dhu/stop endpoint exists and responds"""
        response = requests.post(f"{BASE_URL}/api/dhu/stop")
        assert response.status_code == 200
        data = response.json()
        
        assert "status" in data
        print(f"✓ POST /api/dhu/stop responds: {data['status']}")


# Cleanup fixture
if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
