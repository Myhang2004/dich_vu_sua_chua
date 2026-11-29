-- Keep historical test records isolated, but disable their retired clock bypass.
UPDATE `service_requests` SET `demo_time_enabled`=false WHERE `is_test_request`=true;
