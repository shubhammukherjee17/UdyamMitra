import { NextRequest, NextResponse } from 'next/server';
import { sendTeamInviteEmail, isSmtpConfigured } from '@/lib/email/mailer';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, roleTitle = 'Team Member', businessName = 'Our Business', inviterName = 'Administrator' } = body;

    if (!email || !email.includes('@')) {
      return NextResponse.json(
        { success: false, error: 'Valid email address is required.' },
        { status: 400 }
      );
    }

    // Determine base URL
    const origin = req.headers.get('origin') || req.headers.get('referer');
    let appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    if (origin) {
      try {
        const parsed = new URL(origin);
        appUrl = parsed.origin;
      } catch {
        // fallback to appUrl
      }
    }

    const loginUrl = `${appUrl}/login?email=${encodeURIComponent(email)}`;
    const emailSubject = `Invitation: Join ${businessName} on UdyamMitra`;
    const emailBody = `Hello,\n\nYou have been invited by ${inviterName} to join the team for ${businessName} on UdyamMitra as ${roleTitle}.\n\nTo accept and access the business workspace:\n1. Open: ${loginUrl}\n2. Sign in with your email (${email})\n\nYour permissions will be activated automatically upon login.\n\nWelcome aboard,\nUdyamMitra Team`;

    // Always prepare a 1-click Web Gmail compose link as an instant fallback
    const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
      email
    )}&su=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;

    // Check if SMTP is configured in .env
    const configured = isSmtpConfigured();

    if (!configured) {
      return NextResponse.json({
        success: false,
        configured: false,
        message: 'SMTP credentials (SMTP_USER / SMTP_PASS) are not set in .env.',
        gmailComposeUrl,
      });
    }

    // Attempt to dispatch via Nodemailer / SMTP
    const result = await sendTeamInviteEmail({
      to: email,
      roleTitle,
      businessName,
      inviterName,
      appUrl,
    });

    if (result.success) {
      return NextResponse.json({
        success: true,
        configured: true,
        message: `Invitation email sent successfully to ${email}!`,
        gmailComposeUrl,
      });
    } else {
      return NextResponse.json({
        success: false,
        configured: true,
        error: result.error,
        message: `Failed to deliver email via SMTP: ${result.error}`,
        gmailComposeUrl,
      });
    }
  } catch (error: any) {
    console.error('Error in /api/team/invite:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
