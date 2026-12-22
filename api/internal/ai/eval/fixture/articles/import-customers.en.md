# Import customers from a file

You can bring customers from a spreadsheet or another program as a CSV file.

## Prepare the file

- One line for each customer, the names of the columns in the first line.
- At least one column with a name.
- Saved as CSV in UTF-8. In Excel choose "CSV UTF-8". Otherwise letters such as ü or ş are broken.
- At most 20,000 lines and 10 MB. Split larger files.

Excel files (.xlsx) cannot be read; save them as CSV first.

## Import

1. Open Customers, press the three dots and choose Import.
2. Choose the file.
3. Say which column is which. Columns you do not need can be skipped.
4. Look at the first ten lines and press Import.

It takes about a minute for 1,000 customers. You get an e-mail at the end with a list of the lines that could not be read and the reason.

## Customers who exist already

A line with a known e-mail address updates that customer. Empty cells change nothing. Without an e-mail address a new customer is always made.

## Undo

An import can be undone for 7 days: Customers, three dots, Imports, Undo. Customers who booked meanwhile are kept.

## What cannot be imported

Bookings, payments and class packs cannot be imported from a file. Add packs that are still valid by hand on the customer's page. Future bookings have to be entered by hand too.

## Permission

Import only people who are your customers. An import sends no message to anyone. For newsletters you need their consent; the import has a column for it, "newsletter", with yes or no.
