-- Migration 003: Add payment_details column to invoices table
ALTER TABLE invoices ADD COLUMN payment_details TEXT;

